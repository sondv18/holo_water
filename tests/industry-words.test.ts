// SPDX-License-Identifier: GPL-3.0-or-later
// Quét chữ ngành khác còn sót sau khi dựng từ khuôn (khuôn gốc là cửa hàng vật liệu xây dựng, trước đó là tạp hóa).
// Quét mã nguồn, tài liệu, bộ cài, launcher, dữ liệu mẫu, tour hướng dẫn và từ điển tiếng Anh.
// Làm app mới từ khuôn này: thay danh sách BANNED bằng chữ của ngành nước (vỏ bình, nước uống…).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const BANNED: RegExp[] = [
  /xi măng/i,
  /vật liệu xây dựng/i,
  /\bVLXD\b/,
  /công trình/i,
  /thi công/i,
  /chủ đầu tư/i,
  /(^|[^\p{L}])thợ([^\p{L}]|$)/iu,
  /sắt thép|thép cây|cây thép/i,
  /(^|[^\p{L}])gạch([^\p{L}]|$)/iu,
  /cát đá/i,
  /lãi chuyến/i,
  /tạp hóa/i,
  /\bcement\b/i,
  /\bconstruction\b/i,
  /\brebar\b/i,
  /building materials?/i,
  /\bcontractors?\b/i,
  /\bgrocer(y|ies)?\b/i,
];

const ROOT = path.resolve(__dirname, '..');
const DIRS = ['apps/server/src', 'apps/web/src', 'apps/web/public', 'apps/web/index.html', 'packages/shared/src', 'docs', 'installer', 'launcher', 'deploy', 'scripts', 'tests'];
const FILES = ['README.md', 'CLAUDE.md', 'CHANGELOG.md', 'MIEN-TRU-TRACH-NHIEM.md', 'DIEU-KHOAN-BO-SUNG.md', 'SECURITY.md', 'CONTRIBUTING.md', 'AUTHORS', 'package.json'];
const EXT = /\.(ts|tsx|mjs|cjs|js|json|md|txt|html|css|nsi|nsh|cs|manifest|ps1|yml|yaml|sh|webmanifest|svg)$|^(Caddyfile|AUTHORS)$/;
const SELF = path.join('tests', 'industry-words.test.ts');

function walk(p: string, out: string[]): void {
  const abs = path.join(ROOT, p);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  if (st.isFile()) {
    if (EXT.test(path.basename(p))) out.push(p);
    return;
  }
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'bin', 'obj', '.devdata'].includes(e.name)) continue;
    walk(path.join(p, e.name), out);
  }
}

describe('Không còn chữ ngành khác', () => {
  it('mã nguồn, tài liệu, bộ cài, dữ liệu mẫu, tour, bản dịch', () => {
    const files: string[] = [];
    for (const d of DIRS) walk(d, files);
    for (const f of FILES) walk(f, files);
    const hits: string[] = [];
    for (const f of files) {
      if (path.normalize(f) === SELF) continue;
      const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        for (const re of BANNED) if (re.test(line)) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
