// The smallest WebM file that browsers accept: one track of Opus. https://www.webmproject.org/docs/container/

const bytes = (value: number, count: number): Buffer => {
  const out = Buffer.alloc(count);
  out.writeUIntBE(value, 0, count);
  return out;
};
const float = (value: number): Buffer => {
  const out = Buffer.alloc(8);
  out.writeDoubleBE(value);
  return out;
};
/** An element: its number, its length and what is in it. */
const el = (id: number, ...inside: Buffer[]): Buffer => {
  const data = Buffer.concat(inside);
  const size = bytes(data.length, 4);
  size[0]! |= 0x10; // "this length takes four bytes"
  return Buffer.concat([bytes(id, Math.ceil((32 - Math.clz32(id)) / 8)), size, data]);
};

/** `head` is what the encoder calls its description. Every packet lasts 20 milliseconds. */
export function packWebm(head: Buffer, packets: Buffer[]): Buffer {
  const early = head.readUInt16LE(10); // samples at 48 kHz that the decoder should drop
  const second = 50;
  const clusters: Buffer[] = [];
  for (let from = 0; from < packets.length; from += second) {
    const blocks = packets.slice(from, from + second).map((packet, i) => el(0xa3, bytes(0x81, 1), bytes(i * 20, 2), bytes(0x80, 1), packet));
    clusters.push(el(0x1f43b675, el(0xe7, bytes(from * 20, 4)), ...blocks));
  }
  const track = el(
    0xae,
    el(0xd7, bytes(1, 1)), el(0x73c5, bytes(1, 1)), el(0x83, bytes(2, 1)), el(0x86, Buffer.from('A_OPUS')), el(0x63a2, head),
    el(0x56aa, bytes(Math.round((early / 48_000) * 1e9), 4)), el(0x56bb, bytes(80_000_000, 4)),
    el(0xe1, el(0xb5, float(48_000)), el(0x9f, bytes(head[9]!, 1))),
  );
  const name = Buffer.from('juragan');
  return Buffer.concat([
    el(0x1a45dfa3, el(0x4286, bytes(1, 1)), el(0x42f7, bytes(1, 1)), el(0x42f2, bytes(4, 1)), el(0x42f3, bytes(8, 1)), el(0x4282, Buffer.from('webm')), el(0x4287, bytes(4, 1)), el(0x4285, bytes(2, 1))),
    el(0x18538067, el(0x1549a966, el(0x2ad7b1, bytes(1_000_000, 3)), el(0x4489, float(packets.length * 20)), el(0x4d80, name), el(0x5741, name)), el(0x1654ae6b, track), ...clusters),
  ]);
}
