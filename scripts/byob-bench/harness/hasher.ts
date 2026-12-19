export class Hasher {
  private _hash = 0x811c9dc5;
  private _length = 0;

  public bytes(bytes: Uint8Array) {
    let hash = this._hash;
    for (let i = 0; i < bytes.length; i++) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193);
    }
    this._hash = hash >>> 0;
    this._length += bytes.length;
  }

  public floats(samples: Float32Array) {
    this.bytes(
      new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength),
    );
  }

  public number(value: number) {
    this.floats(new Float32Array([value]));
  }

  public digest() {
    return `${this._hash.toString(16).padStart(8, "0")}:${this._length}`;
  }
}

export class NullHasher extends Hasher {
  private _touched = 0;

  public override bytes(bytes: Uint8Array) {
    if (bytes.length > 0) this._touched ^= bytes[0] ^ bytes[bytes.length - 1];
  }

  public override digest() {
    return `unhashed:${this._touched}`;
  }
}
