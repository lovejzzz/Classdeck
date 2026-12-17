// A tiny zip writer (stored, no compression): enough for course export packages.
//   zip(files)            → the whole zip in memory (small things only)
//   ZipWriter.create(file) → a zip written to disk as it goes, a file at a time and a chunk at a time, so a course full
//                            of video never sits in memory. ZIP64 when it needs it (past 4 GB, or 65,535 files).
import zlib from "node:zlib";
import fs from "node:fs/promises";

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

// (Node's own, in C, when this Node has it: Node 22.2 and later.)
const native = (zlib as unknown as { crc32?: (data: Uint8Array, value?: number) => number }).crc32;

/** A CRC-32 over `data`, carried on from `prev` (the CRC of what came before it). */
export function crc32(data: Uint8Array, prev = 0): number {
  if (native) return native(data, prev) >>> 0;
  let c = (prev ^ 0xffffffff) >>> 0;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const MAX32 = 0xffffffff, MAX16 = 0xffff;

function localHeader(name: Buffer, crc: number, size: number) {
  const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0);
  h.writeUInt16LE(20, 4);
  h.writeUInt16LE(0x0800, 6); // UTF-8 names
  h.writeUInt32LE(crc, 14);
  h.writeUInt32LE(size, 18);
  h.writeUInt32LE(size, 22);
  h.writeUInt16LE(name.length, 26);
  return h;
}

/** One file's entry in the central directory. (Past 4 GB into the zip, its offset goes in a ZIP64 extra field.) */
function centralHeader(name: Buffer, crc: number, size: number, offset: number) {
  const far = offset >= MAX32;
  const c = Buffer.alloc(46 + (far ? 12 : 0));
  c.writeUInt32LE(0x02014b50, 0);
  c.writeUInt16LE(far ? 45 : 20, 4);
  c.writeUInt16LE(far ? 45 : 20, 6);
  c.writeUInt16LE(0x0800, 8);
  c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(size, 20);
  c.writeUInt32LE(size, 24);
  c.writeUInt16LE(name.length, 28);
  c.writeUInt16LE(far ? 12 : 0, 30);
  c.writeUInt32LE(far ? MAX32 : offset, 42);
  if (far) {
    c.writeUInt16LE(0x0001, 46);
    c.writeUInt16LE(8, 48);
    c.writeBigUInt64LE(BigInt(offset), 50);
  }
  return Buffer.concat([c.subarray(0, 46), name, c.subarray(46)]);
}

/** The end of the zip (with the ZIP64 end record and its locator first, when the counts or offsets need it). */
function endRecords(count: number, cdOffset: number, cdSize: number) {
  const big = count >= MAX16 || cdOffset >= MAX32 || cdSize >= MAX32;
  const parts: Buffer[] = [];
  if (big) {
    const z = Buffer.alloc(56);
    z.writeUInt32LE(0x06064b50, 0);
    z.writeBigUInt64LE(BigInt(44), 4);
    z.writeUInt16LE(45, 12);
    z.writeUInt16LE(45, 14);
    z.writeBigUInt64LE(BigInt(count), 24);
    z.writeBigUInt64LE(BigInt(count), 32);
    z.writeBigUInt64LE(BigInt(cdSize), 40);
    z.writeBigUInt64LE(BigInt(cdOffset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    loc.writeBigUInt64LE(BigInt(cdOffset + cdSize), 8);
    loc.writeUInt32LE(1, 16);
    parts.push(z, loc);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Math.min(count, MAX16), 8);
  end.writeUInt16LE(Math.min(count, MAX16), 10);
  end.writeUInt32LE(Math.min(cdSize, MAX32), 12);
  end.writeUInt32LE(Math.min(cdOffset, MAX32), 16);
  parts.push(end);
  return Buffer.concat(parts);
}

/** The whole zip in memory: for small things. */
export function zip(files: { name: string; data: Buffer | string }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const data = typeof f.data === "string" ? Buffer.from(f.data, "utf8") : f.data;
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(data);
    locals.push(localHeader(name, crc, data.length), name, data);
    central.push(centralHeader(name, crc, data.length, offset));
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  return Buffer.concat([...locals, cd, endRecords(files.length, offset, cd.length)]);
}

/** A zip written to a file as it goes. Each entry's header is written first and filled in once its bytes are in. */
export class ZipWriter {
  private pos = 0;
  private entries: { name: Buffer; crc: number; size: number; offset: number }[] = [];
  // (One entry at a time, whoever adds them.)
  private chain: Promise<unknown> = Promise.resolve();
  private fh: fs.FileHandle;
  private constructor(fh: fs.FileHandle) { this.fh = fh; }

  static async create(file: string) {
    return new ZipWriter(await fs.open(file, "w"));
  }

  /** How many bytes are written so far. */
  get size() { return this.pos; }

  private queue<T>(f: () => Promise<T>): Promise<T> {
    const p = this.chain.then(f);
    this.chain = p.catch(() => {});
    return p;
  }

  private async put(buf: Uint8Array) {
    let done = 0;
    while (done < buf.length) {
      const { bytesWritten } = await this.fh.write(buf, done, buf.length - done, this.pos + done);
      done += bytesWritten;
    }
    this.pos += buf.length;
  }

  /** An entry from bytes already in hand. */
  add(name: string, data: Buffer | string) {
    const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    return this.addStream(name, async function* () { yield bytes; }, 1);
  }

  /**
   * An entry read a chunk at a time from `open()`. If reading fails partway, what was written of it is cut off and
   * it's read again from the start (`tries` times in all); then the error is thrown.
   */
  addStream(name: string, open: () => AsyncIterable<Uint8Array>, tries = 2) {
    return this.queue(async () => {
      const nameBuf = Buffer.from(name, "utf8");
      const start = this.pos;
      for (let t = 1; ; t++) {
        try {
          await this.put(Buffer.concat([localHeader(nameBuf, 0, 0), nameBuf]));
          let crc = 0, size = 0;
          for await (const chunk of open()) {
            size += chunk.length;
            // (Uploads are 200 MB at most: a file this big means something is wrong.)
            if (size >= MAX32) throw new Error(`“${name}” is over 4 GB, too big for one file in the package`);
            crc = crc32(chunk, crc);
            await this.put(chunk);
          }
          const fill = Buffer.alloc(12);
          fill.writeUInt32LE(crc, 0);
          fill.writeUInt32LE(size, 4);
          fill.writeUInt32LE(size, 8);
          await this.fh.write(fill, 0, 12, start + 14);
          this.entries.push({ name: nameBuf, crc, size, offset: start });
          return;
        } catch (e) {
          await this.fh.truncate(start);
          this.pos = start;
          if (t >= tries) throw e;
        }
      }
    });
  }

  /** The central directory and the end: the zip is whole. Returns its size in bytes. */
  close() {
    return this.queue(async () => {
      const cdOffset = this.pos;
      let batch: Buffer[] = [], n = 0;
      for (const e of this.entries) {
        const b = centralHeader(e.name, e.crc, e.size, e.offset);
        batch.push(b); n += b.length;
        if (n > 1 << 20) { await this.put(Buffer.concat(batch)); batch = []; n = 0; }
      }
      if (batch.length) await this.put(Buffer.concat(batch));
      await this.put(endRecords(this.entries.length, cdOffset, this.pos - cdOffset));
      await this.fh.close();
      return this.pos;
    });
  }

  /** Stop without finishing (the file is left as it is, for the caller to delete). */
  async abort() {
    await this.chain.catch(() => {});
    await this.fh.close().catch(() => {});
  }
}
