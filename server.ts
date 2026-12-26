import express, { type Request, type Response } from "express";
import cors from "cors";
import fs from "node:fs";
import {
  extractFiles,
  syncFiles,
  type FileMetadata,
} from "./lib/sync.js";
import { PHOTOS_ROOT, OUT_DIR } from './lib/config';

const PORT = Number(process.env.PORT) || 3849;

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: "50mb" }));

/**
 * POST /api/files
 * Body: { files: Array<metadata objects> } or a raw array (normalized to { files })
 */
app.post("/api/files", async (req: Request, res: Response) => {
  const files = extractFiles(req.body);

  if (files === null) {
    return res.status(400).json({
      ok: false,
      error: "Expected JSON body: { files: [...] } or a top-level array",
    });
  }

  fs.writeFileSync("cache/files.json", JSON.stringify(files, null, 2));

  const { received, summary } = await syncFiles(files as FileMetadata[]);

  res.json({ ok: true, received, summary });
});

app.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true, service: "photosync" });
});

app.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
  console.log(`POST metadata: http://localhost:${PORT}/api/files`);
    console.log(`Reading from ${PHOTOS_ROOT} and writing to ${OUT_DIR}, make sure they are mounted`)
});
