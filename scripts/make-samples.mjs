// Generates sample files for manually testing tools: node scripts/make-samples.mjs
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const out = new URL('../.samples/', import.meta.url);
mkdirSync(out, { recursive: true });

// Tiny PNG encoder (RGB gradient) so the PDF has an embedded picture.
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = (x * 255) / w;
      raw[i + 1] = (y * 255) / h;
      raw[i + 2] = 160;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const img = png(320, 200);
writeFileSync(new URL('photo.png', out), img);

async function report(version) {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const b = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let p = 1; p <= 2; p++) {
    const page = doc.addPage([595, 842]);
    let y = 780;
    page.drawText(p === 1 ? 'Quarterly Sales Report' : 'Regional Details', { x: 50, y, size: 24, font: b });
    y -= 40;
    page.drawText('Summary', { x: 50, y, size: 16, font: b });
    y -= 24;
    const para = version === 1
      ? ['Sales grew steadily across all regions this quarter.', 'The north region led with strong demand for new products.', 'Costs stayed within the planned budget.']
      : ['Sales grew steadily across all regions this quarter.', 'The south region led with strong demand for new products.', 'Costs stayed within the planned budget.', 'A new store opened in Pune.'];
    for (const l of para) {
      page.drawText(l, { x: 50, y, size: 11, font: f });
      y -= 16;
    }
    y -= 10;
    page.drawText('• First bullet point', { x: 50, y, size: 11, font: f });
    y -= 16;
    page.drawText('• Second bullet point', { x: 50, y, size: 11, font: f });
    y -= 30;
    const rows = [['Region', 'Q1', 'Q2', 'Total'], ['North', '1200', '1350', '2550'], ['South', '980', version === 1 ? '1100' : '1150', version === 1 ? '2080' : '2130'], ['East', '760', '820', '1580']];
    for (const r of rows) {
      r.forEach((c, i) => page.drawText(c, { x: 50 + i * 110, y, size: 11, font: r === rows[0] ? b : f }));
      y -= 18;
    }
    if (p === 1) {
      const pic = await doc.embedPng(img);
      page.drawImage(pic, { x: 50, y: y - 220, width: 320, height: 200 });
    }
    page.drawRectangle({ x: 40, y: 40, width: 515, height: 1, color: rgb(0.7, 0.7, 0.7) });
  }
  return doc.save();
}
writeFileSync(new URL('report-v1.pdf', out), await report(1));
writeFileSync(new URL('report-v2.pdf', out), await report(2));

// Bank-statement style PDF for PDF to Excel / Word: wrapped paragraph, Indian amounts, account number.
async function statement() {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const b = await doc.embedFont(StandardFonts.HelveticaBold);
  const it = await doc.embedFont(StandardFonts.HelveticaOblique);
  const page = doc.addPage([595, 842]);
  page.drawText('Account Statement', { x: 50, y: 780, size: 22, font: b });
  page.drawText('Account No: 001234567890123', { x: 50, y: 752, size: 11, font: f });
  const para = ['This statement lists every transaction on your savings account for the month of', 'September 2026. Please check each entry and report any mismatch to your branch', 'within fifteen days of receiving this statement.'];
  para.forEach((l, k) => page.drawText(l, { x: 50, y: 724 - k * 14, size: 11, font: f }));
  page.drawText('Amounts are in Indian rupees.', { x: 50, y: 674, size: 11, font: it });
  const rows = [
    ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
    ['01/09/2026', 'Opening balance', '', '', '1,25,000.00'],
    ['03/09/2026', 'UPI grocery store', '2,450.50', '', '1,22,549.50'],
    ['05/09/2026', 'Salary credit', '', '85,000.00', '2,07,549.50'],
    ['12/09/2026', 'Electricity bill', '(1,200.00)', '', '2,06,349.50'],
    ['30/09/2026', 'Interest', '', '312.00', '2,06,661.50'],
  ];
  const xs = [50, 130, 300, 390, 480];
  rows.forEach((r, k) => r.forEach((c, j) => c && page.drawText(c, { x: xs[j], y: 630 - k * 20, size: 10, font: k === 0 ? b : f })));
  return doc.save();
}
writeFileSync(new URL('statement.pdf', out), await statement());

let csv = 'id,name,city,amount\n';
for (let i = 1; i <= 2500; i++) csv += `${i},"Person ${i}",${['Delhi', 'Mumbai', '"Pune, MH"'][i % 3]},${(i * 7) % 1000}\n`;
writeFileSync(new URL('data.csv', out), csv);

writeFileSync(
  new URL('catalog.xml', out),
  `<?xml version="1.0"?><catalog><book id="b1"><title>Alpha</title><author>Ann</author><price currency="INR">250</price></book><book id="b2"><title>Beta</title><author>Bob</author><author>Bea</author><price currency="INR">300</price></book><book id="b3"><title>Gamma</title><author>Cy</author><price currency="USD">9</price></book></catalog>`,
);
writeFileSync(new URL('logo.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#7c3aed"/><text x="50" y="62" font-size="36" text-anchor="middle" fill="#fff" font-family="Arial">108</text></svg>`);
console.log('samples written to .samples/');
