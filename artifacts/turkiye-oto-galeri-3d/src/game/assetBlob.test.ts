import assert from 'node:assert/strict';
import { readAssetBlob } from './assetBlob';

const bytes = new Uint8Array(10_754_448);
bytes[0] = 0x67;
bytes[bytes.length - 1] = 0x42;
const response = new Response(bytes, { headers: { 'Content-Type': 'model/gltf-binary' } });
response.blob = async () => { throw new Error('The streamed blob path must not be used'); };
const blob = await readAssetBlob(response);
assert.equal(blob.size, bytes.length);
assert.equal(blob.type, 'model/gltf-binary');
assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
console.log('Large binary asset bytes preserved without Response.blob()');
