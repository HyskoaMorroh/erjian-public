(function () {
  'use strict';
  function decode(buffer) {
    const bytes = new Uint8Array(buffer);
    const decodeAs = encoding => new TextDecoder(encoding, {fatal: true}).decode(bytes);
    const utf32le = bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0 && bytes[3] === 0;
    const utf32be = bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0xfe && bytes[3] === 0xff;
    if (utf32le || utf32be) throw new Error('不支持 UTF-32，请将文件保存为 UTF-8、UTF-16 或 GB 18030。');
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return decodeAs('utf-16le');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeAs('utf-16be');
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decodeAs('utf-8');
    try { return decodeAs('utf-8'); }
    catch { return decodeAs('gb18030'); }
  }
  window.ErjianDocumentText = {decode};
}());
