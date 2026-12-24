// The fragment key stays in the browser. PIN clients wrap a random key with the TV's ephemeral public key.
function sealLogin(payload, fragment, publicKey) {
  function randomBytes(length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return String.fromCharCode(...bytes);
  }
  const qr = /^[0-9a-f]{32}$/.test(fragment);
  const key = qr ? forge.util.hexToBytes(fragment) : randomBytes(32);
  const iv = randomBytes(12);
  const cipher = forge.cipher.createCipher('AES-GCM', key);
  cipher.start({ iv });
  cipher.update(forge.util.createBuffer(JSON.stringify(payload), 'utf8'));
  if (!cipher.finish()) throw Error('Encryption failed');
  const encode = forge.util.encode64;
  const data = encode(cipher.output.getBytes() + cipher.mode.tag.getBytes());
  const wrapped = qr ? '' : encode(forge.pki.publicKeyFromPem(publicKey).encrypt(key, 'RSA-OAEP', {
    md: forge.md.sha256.create(), mgf1: { md: forge.md.sha256.create() }, seed: randomBytes(32),
  }));
  return JSON.stringify({ iv: encode(iv), data, wrapped });
}
