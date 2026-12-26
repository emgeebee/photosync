import fs from "node:fs";
import { syncFiles, type FileMetadata } from "./lib/sync.js";

const files = JSON.parse(
  fs.readFileSync("cache/files.json", "utf8"),
) as FileMetadata[];

await syncFiles(files);
