// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu tiếng Việt viết thẳng trong t('...') / translate(lang, '...') ở giao diện và server phải có bản tiếng Anh.
// Chỉ quét chuỗi hằng (không quét chuỗi ghép biến). Thiếu thì giao diện tiếng Anh hiện lẫn tiếng Việt.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en/index.ts';

const ROOTS = ['apps/web/src', 'apps/server/src'];
const SKIP = /onboarding[\\/]/; // module Hướng dẫn có từ điển riêng (onboarding.test.ts kiểm tra)

function files(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Lấy các chuỗi hằng trong t('..'), t("..") và translate(x, '..'). */
export function literalKeys(src: string): string[] {
  const keys: string[] = [];
  for (const m of src.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*[,)]/g)) keys.push(m[2]!.replace(/\\(['"\\])/g, '$1'));
  for (const m of src.matchAll(/\btranslate\(\s*[\w.]+\s*,\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*[,)]/g)) keys.push(m[2]!.replace(/\\(['"\\])/g, '$1'));
  return keys;
}

describe('Bản dịch tiếng Anh đủ cho mọi câu trong mã nguồn', () => {
  it('không câu t(...) nào thiếu tiếng Anh', () => {
    const missing = new Set<string>();
    for (const root of ROOTS)
      for (const f of files(root)) {
        if (SKIP.test(f)) continue;
        for (const k of literalKeys(fs.readFileSync(f, 'utf8'))) {
          if (!/[À-ỹ]/.test(k)) continue; // không có chữ tiếng Việt: tên riêng, ký hiệu
          if (EN[k] === undefined) missing.add(k);
        }
      }
    if (process.env.I18N_DUMP) fs.writeFileSync(process.env.I18N_DUMP, JSON.stringify([...missing].sort(), null, 1));
    expect([...missing].sort()).toEqual([]);
  });
});
