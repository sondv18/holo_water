// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Barcode, Download, Plus, Trash2, Upload } from 'lucide-react';
import { chainFactor, formatFactor, parseQty, type ProductDto } from '@water/shared';
import { api, ApiError, download, errMsg } from '../lib/api.ts';
import { money, qty } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { confirmDialog } from '../components/dialogs.tsx';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Pager, Select, Table, Tabs } from '../components/ui.tsx';

interface Unit {
  id: string;
  name: string;
  allowDecimal: boolean;
  active: boolean;
}
interface Category {
  id: string;
  name: string;
  active: boolean;
  productCount: number;
}

export default function Products() {
  const can = useApp((s) => s.can);
  const [tab, setTab] = useState<'products' | 'categories' | 'units'>('products');
  return (
    <div>
      <PageHeader title={t('Sản phẩm')} />
      <div data-tour="products-tabs">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'products', label: t('Danh sách sản phẩm') },
          { value: 'categories', label: t('Danh mục') },
          { value: 'units', label: t('Đơn vị tính') },
        ]}
      />
      </div>
      {tab === 'products' && <ProductList canWrite={can('products.write')} />}
      {tab === 'categories' && <Categories canWrite={can('products.write')} />}
      {tab === 'units' && <Units canWrite={can('products.write')} />}
    </div>
  );
}

function ProductList({ canWrite }: { canWrite: boolean }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [active, setActive] = useState('active');
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<ProductDto | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories') });
  const list = useQuery({
    queryKey: ['products', q, cat, active, offset],
    queryFn: () => api.get<{ items: ProductDto[]; total: number }>(`/products?q=${encodeURIComponent(q)}&categoryId=${cat}&active=${active}&limit=50&offset=${offset}`),
  });
  return (
    <>
      <div data-tour="products-filter" className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-72"
          placeholder={t('Tìm tên (không dấu), mã, mã vạch…')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <Select className="w-48" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">{t('Tất cả danh mục')}</option>
          {cats.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select className="w-40" value={active} onChange={(e) => setActive(e.target.value)}>
          <option value="active">{t('Đang bán')}</option>
          <option value="inactive">{t('Ngừng bán')}</option>
          <option value="all">{t('Tất cả')}</option>
        </Select>
        <div className="ml-auto flex gap-2">
          {canWrite && (
            <>
              <Button data-tour="products-import" variant="outline" onClick={() => setImporting(true)}>
                <Upload size={16} /> {t('Nhập từ Excel')}
              </Button>
              <Button data-tour="products-add" onClick={() => setEdit('new')}>
                <Plus size={16} /> {t('Thêm sản phẩm')}
              </Button>
            </>
          )}
        </div>
      </div>
      <Table
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={canWrite ? (r) => setEdit(r) : undefined}
        columns={[
          { key: 'sku', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
          {
            key: 'name',
            primary: true,
            header: t('Tên sản phẩm'),
            render: (r) => (
              <div>
                <div className="font-medium">
                  {r.name} {!r.active && <Badge color="red">{t('Ngừng bán')}</Badge>}
                </div>
                <div className="text-xs text-slate-500">{r.units.flatMap((u) => u.barcodes).join(', ')}</div>
              </div>
            ),
          },
          { key: 'cat', header: t('Danh mục'), render: (r) => r.categoryName ?? '' },
          {
            key: 'units',
            header: t('Đơn vị · giá lẻ / văn phòng / đại lý'),
            render: (r) => (
              <div className="space-y-0.5 text-xs">
                {r.units.map((u) => (
                  <div key={u.id}>
                    <b>{u.unitName}</b>
                    {!u.isBase && ` (= ${formatFactor(u.factorMilli)} ${r.baseUnitName})`}: {money(u.retailPriceMinor)}
                    {u.businessPriceMinor !== null && ` / ${money(u.businessPriceMinor)}`}
                    {u.dealerPriceMinor !== null && ` / ${money(u.dealerPriceMinor)}`}
                  </div>
                ))}
              </div>
            ),
          },
          { key: 'cost', header: t('Giá vốn BQ'), align: 'right', render: (r) => money(r.avgCostMinor) },
          {
            key: 'stock',
            header: t('Tồn'),
            align: 'right',
            render: (r) => (r.trackInventory ? <span className={r.qtyOnHandMilli <= 0 ? 'font-semibold text-red-600' : ''}>{qty(r.qtyOnHandMilli)} {r.baseUnitName}</span> : <span className="text-slate-400">{t('Không theo dõi')}</span>),
          },
        ]}
      />
      <Pager total={list.data?.total ?? 0} limit={50} offset={offset} onChange={setOffset} />
      {edit && <ProductForm product={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

interface UnitRow {
  id?: string;
  unitId: string;
  /** Số đơn vị "parent" trong 1 đơn vị này (chuỗi người dùng nhập, cho phép số lẻ). */
  per: string;
  /** Chỉ số dòng đơn vị làm mốc (mặc định dòng đơn vị gốc). */
  parent: number;
  isBase: boolean;
  retailPriceMinor: number | null;
  businessPriceMinor: number | null;
  dealerPriceMinor: number | null;
  barcodes: string;
  active: boolean;
}

function ProductForm({ product, onClose }: { product: ProductDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const units = useQuery({ queryKey: ['units'], queryFn: () => api.get<Unit[]>('/units') });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories') });
  const [sku, setSku] = useState(product?.sku ?? '');
  const [name, setName] = useState(product?.name ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [track, setTrack] = useState(product?.trackInventory ?? true);
  const [active, setActive] = useState(product?.active ?? true);
  const [returnable, setReturnable] = useState(product?.returnable ?? false);
  const [shellDeposit, setShellDeposit] = useState<number | null>(product?.shellDepositMinor ?? 0);
  const [shellPrice, setShellPrice] = useState<number | null>(product?.shellPriceMinor ?? 0);
  const [rows, setRows] = useState<UnitRow[]>(
    product
      ? product.units.map((u) => ({
          id: u.id,
          unitId: u.unitId,
          per: formatFactor(u.factorMilli),
          parent: Math.max(0, product.units.findIndex((x) => x.isBase)),
          isBase: u.isBase,
          retailPriceMinor: u.retailPriceMinor,
          businessPriceMinor: u.businessPriceMinor,
          dealerPriceMinor: u.dealerPriceMinor,
          barcodes: u.barcodes.join(', '),
          active: u.active,
        }))
      : [{ unitId: '', per: '1', parent: 0, isBase: true, retailPriceMinor: null, businessPriceMinor: null, dealerPriceMinor: null, barcodes: '', active: true }],
  );
  // Hệ số so với đơn vị gốc (x1000), tính qua chuỗi đơn vị mốc (quy đổi nhiều cấp, BR-01)
  const factorOf = (i: number, depth = 0): number | null => {
    const r = rows[i];
    if (!r) return null;
    if (r.isBase) return 1000;
    const per = parseQty(r.per);
    if (!per || depth > 10) return null;
    const pf = r.parent === i ? 1000 : factorOf(r.parent, depth + 1);
    return pf === null ? null : chainFactor(per, pf);
  };
  const unitName = (id: string) => units.data?.find((u) => u.id === id)?.name ?? '?';
  const baseRow = rows.find((r) => r.isBase);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setRow = (i: number, patch: Partial<UnitRow>) => setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));

  const save = async (activeOverride?: boolean) => {
    setErr(null);
    if (rows.some((r) => !r.unitId)) return setErr(t('Chọn đơn vị cho mọi dòng'));
    if (rows.some((r) => r.retailPriceMinor === null)) return setErr(t('Nhập giá bán lẻ cho mọi đơn vị'));
    if (rows.some((_, i) => !factorOf(i))) return setErr(t('Hệ số quy đổi không hợp lệ'));
    setBusy(true);
    try {
      const body = {
        sku: sku.trim() || null,
        name,
        categoryId: categoryId || null,
        trackInventory: track,
        active: activeOverride ?? active,
        returnable,
        shellDepositMinor: returnable ? (shellDeposit ?? 0) : 0,
        shellPriceMinor: returnable ? (shellPrice ?? 0) : 0,
        units: rows.map((r, i) => ({
          id: r.id,
          unitId: r.unitId,
          factorMilli: factorOf(i)!,
          isBase: r.isBase,
          retailPriceMinor: r.retailPriceMinor ?? 0,
          businessPriceMinor: r.businessPriceMinor,
          dealerPriceMinor: r.dealerPriceMinor,
          barcodes: r.barcodes
            .split(/[,;\s]+/)
            .map((b) => b.trim())
            .filter(Boolean),
          active: r.active,
        })),
      };
      if (product) await api.put(`/products/${product.id}`, body);
      else await api.post('/products', body);
      toast(t('Đã lưu sản phẩm'));
      void qc.invalidateQueries({ queryKey: ['products'] });
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  // Xóa hẳn chỉ khi sản phẩm chưa có giao dịch; đã có thì máy chủ báo PRODUCT_IN_USE -> đề nghị ngừng bán
  const remove = async () => {
    if (!product) return;
    if (!(await confirmDialog(t('Xóa sản phẩm?'), t('Xóa hẳn {name}. Chỉ xóa được sản phẩm chưa từng bán hay nhập kho.', { name: product.name }), t('Xóa'), true))) return;
    setErr(null);
    setBusy(true);
    try {
      await api.del(`/products/${product.id}`);
      toast(t('Đã xóa sản phẩm'));
      void qc.invalidateQueries({ queryKey: ['products'] });
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PRODUCT_IN_USE') {
        setBusy(false);
        if (product.active && (await confirmDialog(t('Không xóa được'), tMsg(e.message), t('Chuyển sang ngừng bán')))) {
          setActive(false);
          await save(false);
        } else if (!product.active) setErr(errMsg(e));
        return;
      }
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const genBarcode = async (i: number) => {
    const r = rows[i]!;
    if (!r.id) return toast(t('Lưu sản phẩm trước rồi mới tạo mã vạch nội bộ'), 'info');
    try {
      const res = await api.post<{ barcode: string }>(`/product-units/${r.id}/internal-barcode`);
      setRow(i, { barcodes: [r.barcodes, res.barcode].filter(Boolean).join(', ') });
      void qc.invalidateQueries({ queryKey: ['products'] });
      toast(t('Đã tạo mã {code}', { code: res.barcode }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={product ? t('Sửa: {name}', { name: product.name }) : t('Thêm sản phẩm')}
      footer={
        <>
          {product && can('products.write') && (
            <Button variant="ghost" className="mr-auto text-red-600! hover:bg-red-50!" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={16} /> {t('Xóa')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!name.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div data-tour="product-form" className="space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label={t('Tên sản phẩm *')} className="md:col-span-2">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Mã hàng')} hint={t('Để trống sẽ tự sinh')}>
            <Input value={sku} onChange={(e) => setSku(e.target.value)} />
          </Field>
          <Field label={t('Danh mục')}>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">{t('— Không —')}</option>
              {cats.data
                ?.filter((c) => c.active || c.id === categoryId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <div className="flex gap-6">
          <Checkbox checked={track} onChange={setTrack} label={t('Theo dõi tồn kho')} />
          <Checkbox checked={active} onChange={setActive} label={t('Đang bán')} />
          <Checkbox checked={returnable} onChange={setReturnable} label={t('Bình có vỏ phải thu hồi')} />
        </div>
        {returnable && (
          <div className="grid gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3 md:grid-cols-2">
            <Field label={t('Tiền cọc mỗi vỏ')} hint={t('Thu khi khách nhận vỏ mới, trả lại khi khách trả vỏ')}>
              <MoneyInput value={shellDeposit} onChange={setShellDeposit} />
            </Field>
            <Field label={t('Giá vỏ (bồi thường khi mất)')} hint={t('Tính vào công nợ khi khách làm mất vỏ chưa cọc')}>
              <MoneyInput value={shellPrice} onChange={setShellPrice} />
            </Field>
            <div className="text-xs text-slate-600 md:col-span-2">{t('Đơn vị gốc của bình có vỏ là một bình (giao số nguyên). Mỗi lần giao ghi số vỏ rỗng thu về.')}</div>
          </div>
        )}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">{t('Đơn vị tính & giá bán')}</h3>
            <Button size="sm" variant="outline" onClick={() => setRows([...rows, { unitId: '', per: '', parent: Math.max(0, rows.findIndex((x) => x.isBase)), isBase: false, retailPriceMinor: null, businessPriceMinor: null, dealerPriceMinor: null, barcodes: '', active: true }])}>
              <Plus size={14} /> {t('Thêm đơn vị quy đổi')}
            </Button>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="w-36 py-1">{t('Đơn vị')}</th>
                <th className="w-52">{t('Quy đổi')}</th>
                <th className="w-32">{t('Giá lẻ *')}</th>
                <th className="w-32">{t('Giá văn phòng')}</th>
                <th className="w-32">{t('Giá đại lý')}</th>
                <th>{t('Mã vạch (cách nhau dấu phẩy)')}</th>
                <th className="w-20 text-center">{t('Bán')}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    <Select value={r.unitId} onChange={(e) => setRow(i, { unitId: e.target.value })} disabled={!!r.id && r.isBase && !!product && product.qtyOnHandMilli !== 0}>
                      <option value="">{t('Chọn…')}</option>
                      {units.data
                        ?.filter((u) => u.active || u.id === r.unitId)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </Select>
                    {units.data?.find((u) => u.id === r.unitId)?.allowDecimal && <div className="mt-1 text-xs text-slate-500">{t('bán lẻ thập phân')}</div>}
                    {r.isBase && <div className="mt-1 text-xs text-brand-700">{t('Đơn vị cơ bản (tồn kho tính theo đơn vị này)')}</div>}
                  </td>
                  <td className="py-2 pr-2">
                    {r.isBase ? (
                      <div className="pt-2 text-slate-400">1</div>
                    ) : (
                      <div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-slate-500">=</span>
                          <Input inputMode="decimal" className="w-20" value={r.per} onChange={(e) => setRow(i, { per: e.target.value })} disabled={!!r.id} />
                          <Select className="w-24" value={r.parent} onChange={(e) => setRow(i, { parent: Number(e.target.value) })} disabled={!!r.id}>
                            {rows.map((x, j) =>
                              j === i || !x.unitId ? null : (
                                <option key={j} value={j}>
                                  {unitName(x.unitId)}
                                </option>
                              ),
                            )}
                          </Select>
                        </div>
                        {factorOf(i) && baseRow && !rows[r.parent]?.isBase && (
                          <div className="mt-1 text-xs text-slate-500">
                            = {formatFactor(factorOf(i)!)} {unitName(baseRow.unitId)}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <MoneyInput value={r.retailPriceMinor} onChange={(v) => setRow(i, { retailPriceMinor: v })} />
                  </td>
                  <td className="py-2 pr-2">
                    <MoneyInput value={r.businessPriceMinor} onChange={(v) => setRow(i, { businessPriceMinor: v })} />
                  </td>
                  <td className="py-2 pr-2">
                    <MoneyInput value={r.dealerPriceMinor} onChange={(v) => setRow(i, { dealerPriceMinor: v })} />
                  </td>
                  <td className="py-2 pr-2">
                    <div className="flex gap-1">
                      <Input value={r.barcodes} onChange={(e) => setRow(i, { barcodes: e.target.value })} />
                      {can('products.write') && (
                        <Button size="sm" variant="outline" className="h-10" title={t('Tạo mã vạch nội bộ')} onClick={() => void genBarcode(i)}>
                          <Barcode size={16} />
                        </Button>
                      )}
                    </div>
                  </td>
                  <td className="py-2 text-center">
                    <input type="checkbox" className="mt-3 h-4 w-4 accent-brand-600" checked={r.active} disabled={r.isBase} onChange={(e) => setRow(i, { active: e.target.checked })} />
                  </td>
                  <td className="py-2">
                    {!r.isBase && !r.id && (
                      <button className="mt-2 text-slate-400 hover:text-red-600" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">{t('VD: Chai (gốc) · Lốc = 6 Chai · Thùng = 24 Chai. Bán 2 thùng sẽ trừ 48 chai trong kho. Giá khai riêng cho từng đơn vị bán; để trống giá văn phòng / đại lý thì dùng giá lẻ.')}</p>
        </div>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [withOpening, setWithOpening] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const doPreview = async (f: File) => {
    setFile(f);
    setBusy(true);
    setErr(null);
    try {
      setPreview(await api.post(`/products-import/preview?filename=${encodeURIComponent(f.name)}`, undefined, { raw: await f.arrayBuffer() } as any));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const commit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await api.post<any>(`/products-import/commit?filename=${encodeURIComponent(file.name)}&withOpening=${withOpening && can('inventory.receive') ? 1 : 0}`, undefined, { raw: await file.arrayBuffer() } as any);
      toast(r.skipped ? t('Đã nhập {n} sản phẩm, bỏ qua {skipped} dòng lỗi', { n: r.created, skipped: r.skipped }) : t('Đã nhập {n} sản phẩm', { n: r.created }));
      void qc.invalidateQueries({ queryKey: ['products'] });
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={t('Nhập sản phẩm từ Excel / CSV')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void commit()} disabled={!preview?.valid} loading={busy}>
            {t('Nhập {n} sản phẩm hợp lệ', { n: preview?.valid ?? 0 })}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => void download('/products-import/template', 'mau-nhap-san-pham.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
            <Download size={16} /> {t('Tải file mẫu')}
          </Button>
          <input type="file" accept=".xlsx,.csv" onChange={(e) => e.target.files?.[0] && void doPreview(e.target.files[0])} />
          {can('inventory.receive') && <Checkbox checked={withOpening} onChange={setWithOpening} label={t('Tạo phiếu nhập tồn đầu từ cột Tồn đầu')} />}
        </div>
        {err && <Alert kind="error">{err}</Alert>}
        {preview && (
          <>
            <Alert kind={preview.invalid ? 'warn' : 'ok'}>
              {t('Hợp lệ')}: <b>{preview.valid}</b> · {t('Lỗi')}: <b>{preview.invalid}</b> ({t('dòng lỗi sẽ bị bỏ qua')})
            </Alert>
            <div className="max-h-[45vh] overflow-auto rounded border border-slate-200">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 text-left">
                  <tr>
                    <th className="px-2 py-1">{t('Dòng')}</th>
                    <th>{t('Mã')}</th>
                    <th>{t('Tên')}</th>
                    <th>{t('ĐV')}</th>
                    <th className="text-right">{t('Giá lẻ')}</th>
                    <th className="text-right">{t('Tồn đầu')}</th>
                    <th>{t('ĐV lớn')}</th>
                    <th>{t('Lỗi')}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r: any) => (
                    <tr key={r.line} className={r.errors.length ? 'bg-red-50' : ''}>
                      <td className="px-2 py-1">{r.line}</td>
                      <td>{r.sku}</td>
                      <td>{r.name}</td>
                      <td>{r.unit}</td>
                      <td className="text-right">{money(r.retail)}</td>
                      <td className="text-right">{r.openingQtyMilli !== null ? qty(r.openingQtyMilli) : ''}</td>
                      <td>{r.bigUnit ? `${r.bigUnit} ×${r.factor}` : ''}</td>
                      <td className="text-red-600">{r.errors.join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function Categories({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories') });
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const save = async () => {
    try {
      if (edit?.id) await api.put(`/categories/${edit.id}`, { name: edit.name, active: edit.active ?? true });
      else await api.post('/categories', { name: edit?.name, active: true });
      void qc.invalidateQueries({ queryKey: ['categories'] });
      setEdit(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <>
      {canWrite && (
        <div className="mb-3 flex justify-end">
          <Button onClick={() => setEdit({ name: '', active: true })}>
            <Plus size={16} /> {t('Thêm danh mục')}
          </Button>
        </div>
      )}
      <Table
        rows={cats.data ?? []}
        rowKey={(r) => r.id}
        onRow={canWrite ? (r) => setEdit(r) : undefined}
        columns={[
          { key: 'n', header: t('Tên danh mục'), render: (r) => r.name },
          { key: 'c', header: t('Số sản phẩm'), align: 'right', render: (r) => r.productCount },
          { key: 'a', header: '', render: (r) => (r.active ? <Badge color="green">{t('Đang dùng')}</Badge> : <Badge>{t('Ẩn')}</Badge>) },
        ]}
      />
      {edit && (
        <Modal open size="sm" onClose={() => setEdit(null)} title={edit.id ? t('Sửa danh mục') : t('Thêm danh mục')} footer={<Button onClick={() => void save()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Tên danh mục')}>
              <Input autoFocus value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void save()} />
            </Field>
            {edit.id && <Checkbox checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label={t('Đang dùng')} />}
          </div>
        </Modal>
      )}
    </>
  );
}

function Units({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const units = useQuery({ queryKey: ['units'], queryFn: () => api.get<Unit[]>('/units') });
  const [edit, setEdit] = useState<Partial<Unit> | null>(null);
  const save = async () => {
    try {
      const body = { name: edit?.name, allowDecimal: edit?.allowDecimal ?? false, active: edit?.active ?? true };
      if (edit?.id) await api.put(`/units/${edit.id}`, body);
      else await api.post('/units', body);
      void qc.invalidateQueries({ queryKey: ['units'] });
      setEdit(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <>
      {canWrite && (
        <div className="mb-3 flex justify-end">
          <Button onClick={() => setEdit({ name: '', allowDecimal: false, active: true })}>
            <Plus size={16} /> {t('Thêm đơn vị')}
          </Button>
        </div>
      )}
      <Table
        rows={units.data ?? []}
        rowKey={(r) => r.id}
        onRow={canWrite ? (r) => setEdit(r) : undefined}
        columns={[
          { key: 'n', header: t('Đơn vị'), render: (r) => r.name },
          { key: 'd', header: t('Bán số lẻ (1,5 kg…)'), render: (r) => (r.allowDecimal ? t('Có') : t('Không')) },
          { key: 'a', header: '', render: (r) => (r.active ? <Badge color="green">{t('Đang dùng')}</Badge> : <Badge>{t('Ẩn')}</Badge>) },
        ]}
      />
      {edit && (
        <Modal open size="sm" onClose={() => setEdit(null)} title={edit.id ? t('Sửa đơn vị') : t('Thêm đơn vị')} footer={<Button onClick={() => void save()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Tên đơn vị')}>
              <Input autoFocus value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Checkbox checked={edit.allowDecimal ?? false} onChange={(v) => setEdit({ ...edit, allowDecimal: v })} label={t('Cho phép bán số lượng thập phân (kg, mét, lít…)')} />
            {edit.id && <Checkbox checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label={t('Đang dùng')} />}
          </div>
        </Modal>
      )}
    </>
  );
}
