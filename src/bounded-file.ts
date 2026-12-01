// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { constants } from "node:fs";
import * as fs from "node:fs/promises";

/** Read the same opened regular file that was validated, with a strict byte cap. */
export async function readBoundedRegularFile(filename: string, options: {
  maxBytes: number;
  minBytes?: number;
  singleLink?: boolean;
  invalidMessage: string;
}): Promise<Buffer> {
  const invalid = () => new Error(options.invalidMessage);
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await fs.open(filename, flags).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code === "ELOOP") throw invalid();
    if (error.code === "ENOENT") {
      // A dangling symbolic link must not be interpreted as a missing history.
      const entry = await fs.lstat(filename).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === "ENOENT") return undefined;
        throw cause;
      });
      if (entry) throw invalid();
    }
    throw error;
  });
  try {
    const info = await handle.stat({ bigint: true });
    // Also reject final-component links on platforms lacking O_NOFOLLOW.
    // Compare the directory entry with the already opened file, not a second open.
    const entry = await fs.lstat(filename, { bigint: true }).catch(() => { throw invalid(); });
    if (!info.isFile() || !entry.isFile() || entry.isSymbolicLink() ||
      info.dev !== entry.dev || info.ino !== entry.ino ||
      (options.singleLink && (info.nlink !== 1n || entry.nlink !== 1n)) ||
      info.size < BigInt(options.minBytes ?? 0) || info.size > BigInt(options.maxBytes)) {
      throw invalid();
    }
    const size = Number(info.size);
    const bytes = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    const after = await handle.stat({ bigint: true });
    if (offset !== size || after.size !== info.size || after.mtimeNs !== info.mtimeNs ||
      after.ctimeNs !== info.ctimeNs || (options.singleLink && after.nlink !== 1n)) {
      throw invalid();
    }
    return bytes.subarray(0, offset);
  } finally { await handle.close(); }
}
