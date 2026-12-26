import path from "node:path";
import fs from "node:fs";
import fsp from "node:fs/promises";
import convert from "heic-convert";
import { exiftool } from "exiftool-vendored";
import { OUT_DIR, PHOTOS_ROOT, PHOTOS_ROOT_NADS} from "./config.js";
import type { FileMetadata, FilesPayload } from "./types.js";

export type { FileMetadata, FilesPayload } from "./types.js";
export { OUT_DIR, PHOTOS_ROOT } from "./config.js";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type YearSummary = {
  year: number;
  total: number;
  busiestMonth: {
    month: number;
    name: string;
    count: number;
  } | null;
};

export type RunSummary = {
  total: number;
  unknownDate: number;
  years: YearSummary[];
};

export function summarizeFiles(files: FileMetadata[]): RunSummary {
  const counts = new Map<number, Map<number, number>>();
  let unknownDate = 0;

  for (const file of files) {
    const timestamp = Number(file.time);
    const date = Number.isFinite(timestamp)
      ? new Date(timestamp * 1000)
      : new Date(NaN);

    if (Number.isNaN(date.getTime())) {
      unknownDate++;
      continue;
    }

    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const months = counts.get(year) ?? new Map<number, number>();
    months.set(month, (months.get(month) ?? 0) + 1);
    counts.set(year, months);
  }

  const years = [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, months]): YearSummary => {
      let busiestMonth: YearSummary["busiestMonth"] = null;
      let total = 0;

      for (const [month, count] of months) {
        total += count;
        if (
          busiestMonth === null ||
          count > busiestMonth.count ||
          (count === busiestMonth.count && month < busiestMonth.month)
        ) {
          busiestMonth = {
            month,
            name: MONTH_NAMES[month - 1],
            count,
          };
        }
      }

      return { year, total, busiestMonth };
    });

  return { total: files.length - unknownDate, unknownDate, years };
}

export function printRunSummary(summary: RunSummary): void {
  console.log("");
  console.log(`Photos summary: ${summary.total} dated record(s)`);
  if (summary.unknownDate > 0) {
    console.log(`- Unknown date: ${summary.unknownDate} record(s)`);
  }
  if (summary.years.length === 0) {
    console.log("- No dated photos in this run");
    return;
  }

  for (const year of summary.years) {
    const busiest = year.busiestMonth;
    const busiestText = busiest
      ? `; busiest month: ${busiest.name} (${busiest.count})`
      : "";
    console.log(`- ${year.year}: ${year.total} photo(s)${busiestText}`);
  }
}

export function recurseFiles(outDir: string): string[] {
  const files = [];
  const filesInOutDir = fs.readdirSync(outDir);
  for (const file of filesInOutDir) {
    const filePath = path.join(outDir, file);
    const fileStat = fs.statSync(filePath);
    if (fileStat.isDirectory()) {
      files.push(...recurseFiles(filePath));
    } else {
      files.push(file);
    }
  }
  return files;
}

export function extractFiles(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object" && "files" in body) {
    const files = (body as FilesPayload).files;
    return Array.isArray(files) ? files : null;
  }
  return null;
}

function isHeicFilename(name: string): boolean {
  const ext = path.extname(name).toLowerCase();
  return ext === ".heic" || ext === ".heif";
}

function progressLabel(index: number, total: number): string {
  return `[${index + 1}/${total}]`;
}

function isPermissionError(err: unknown): boolean {
  return (
    err instanceof Error &&
    "code" in err &&
    (err.code === "EACCES" || err.code === "EPERM")
  );
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function logPermissionFailure(
  step: string,
  operation: "convert" | "copy",
  src: string,
  err: unknown,
): void {
  const errno = err as NodeJS.ErrnoException;
  const blockedPath = errno.path ?? src;

  console.error(
    `[photosync] ${step} ${operation} failed: permission denied at ${blockedPath}`,
  );
  console.error(
    `[photosync] Fix permissions in the Synology UI for /homes/admin and apply permissions to all subfolders, then remount and retry.`,
  );
}

function logConvertFailure(
  filePath: string,
  dest: string,
  err: unknown,
  step: string,
): void {
  if (isPermissionError(err)) {
    logPermissionFailure(step, "convert", filePath, err);
  } else {
    console.error(
      `[photosync] ${step} convert failed ${filePath} → ${dest}: ${getErrorMessage(err)}`,
    );
  }
}

async function convertHeicToJpeg(
  inputPath: string,
  outputPath: string,
): Promise<void> {
  const buffer = await fsp.readFile(inputPath);
  const jpegBuffer = await convert({
    buffer,
    format: "JPEG",
    quality: 0.8,
  });
  await fsp.writeFile(outputPath, jpegBuffer);
}

/** `fs.copyFile` often returns EINVAL on macOS for SMB/NAS paths; read+write always works. */
async function copyFileViaBuffer(src: string, dest: string): Promise<void> {
  await fsp.writeFile(dest, await fsp.readFile(src));
}


function getRoot(userId: number): string | null {
  if (userId === 1) {
    return PHOTOS_ROOT;
  }
  if (userId === 3) {
    return PHOTOS_ROOT_NADS;
  }
  return null;
}

export async function syncOneFile(
  meta: FileMetadata,
  index: number,
  total: number,
  outDir: string,
): Promise<string> {
  const step = progressLabel(index, total);

  const root = getRoot(meta.owner_user_id);
  if (!root) {
    console.error(`not got a root folder for ${JSON.stringify(meta)}`)
    return "";
  }
  const src = path.join(root, meta.additional.folder, meta.filename);

  const date = new Date(parseInt(String(meta.time) + "000"));
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  const second = String(date.getSeconds()).padStart(2, "0");

  const extension = isHeicFilename(meta.filename)
    ? ".jpg"
    : path.extname(meta.filename);

  const filename = `${year}-${month}-${day} ${hour}-${minute}-${second}${extension}`;
  const filenameWithHardcodedJpeg = `${year}-${month}-${day} ${hour}-${minute}-${second}.jpg`;

  const fileFolder = path.join(outDir, year, month);
  const dest = path.join(fileFolder, filename);

  const filenameWithHardcodedJpegPath = path.join(
    fileFolder,
    filenameWithHardcodedJpeg,
  );

  // cleanup files like gifs which got renamed to jpg
  if (
    filenameWithHardcodedJpegPath !== dest &&
    fs.existsSync(path.join(fileFolder, filenameWithHardcodedJpeg))
  ) {
    try {
      fs.unlinkSync(path.join(fileFolder, filenameWithHardcodedJpeg));
    } catch (err) {
      console.error(
        `[photosync] ${step} delete failed`,
        path.join(fileFolder, filenameWithHardcodedJpeg),
        err,
      );
    }
    return dest;
  }

  fs.mkdirSync(fileFolder, { recursive: true });

  console.log(`[photosync] ${step}`, dest);

  // check if the source file exists
  if (!fs.existsSync(src)) {
    console.log(`[photosync] ${step} file not found`, src);
    return "";
  }

  // check if the source file is a directory
  if (fs.statSync(src).isDirectory()) {
    console.log(`[photosync] ${step} is a directory`, src);
    return "";
  }

  // check if the destination file exists - no need to redo
  if (fs.existsSync(dest)) {
    return dest;
  }

  // convert heic to jpeg if needed
  if (isHeicFilename(meta.filename)) {
    console.log(`[photosync] ${step} converting →`, dest);
    try {
      await convertHeicToJpeg(src, dest);
      await exiftool.write(dest, {
        AllDates: `${year}:${month}:${day} ${hour}:${minute}:${second}`,
      });
      console.log(`[photosync] ${step} converted`, dest);
    } catch (err) {
      logConvertFailure(src, dest, err, step);
    }
    return dest;
  }

  try {
    await copyFileViaBuffer(src, dest);
    console.log(`[photosync] ${step} copied`, dest);
  } catch (err) {
    if (isPermissionError(err)) {
      logPermissionFailure(step, "copy", src, err);
    } else {
      console.error(
        `[photosync] ${step} copy failed ${src} → ${dest}: ${getErrorMessage(err)}`,
      );
    }
  }
  return dest;
}

function filterIgnoredFilenames(files: string[]): string[] {
  return files.filter((file) =>
    [".DS_Store", "_original"].every((f) => !file.toLowerCase().includes(f)),
  );
}

export async function syncFiles(
  files: FileMetadata[],
  outDir: string = OUT_DIR,
): Promise<{ received: number; staleFiles: string[]; summary: RunSummary }> {
  let filesInOutDir = filterIgnoredFilenames(recurseFiles(outDir));

  fs.mkdirSync(outDir, { recursive: true });

  console.log(`received ${files.length} file metadata record(s)`);
  console.log(`files already present: ${filesInOutDir.length}`);

  for (let i = 0; i < files.length; i++) {
    const outputfilename = await syncOneFile(files[i], i, files.length, outDir);
    filesInOutDir = filesInOutDir.filter(
      (file) => file !== outputfilename.split("/").pop(),
    );
  }

  const extraFiles = filesInOutDir
    .filter(f => f !== '.DS_Store')
    .map(f => {
        const year = f.slice(0,4)
        const month = f.slice(5,7)
        return `${OUT_DIR}${year}/${month}/${f.replaceAll(' ', '\\ ')}`
    })
    


  console.log(`list of files which are old: ${extraFiles.join(" ")}`);

  const summary = summarizeFiles(files);
  printRunSummary(summary);

  return { received: files.length, staleFiles: filesInOutDir, summary };
}
