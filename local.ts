import fs from "node:fs";
import { syncFiles, type FileMetadata } from "./lib/sync.js";

const files = JSON.parse(
  fs.readFileSync("cache/files.json", "utf8"),
) as FileMetadata[];

syncFiles(files).catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
