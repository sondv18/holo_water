// SPDX-License-Identifier: GPL-3.0-or-later
// Tuyến giao, xe giao hàng và tài xế.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, errMsg } from '../lib/api.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui.tsx';

export default function Fleet() {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<any[]>('/vehicles') });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api.get<any[]>('/drivers') });
  const [veh, setVeh] = useState<any | null>(null);
  const [drv, setDrv] = useState<any | null>(null);
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<any[]>('/routes') });
  const [rt, setRt] = useState<any | null>(null);
  const write = can('fleet.manage');

  const saveRt = async () => {
    try {
      const body = { name: rt.name, driverId: rt.driverId || null, vehicleId: rt.vehicleId || null, note: rt.note || null, active: rt.active ?? true };
      if (rt.id) await api.put(`/routes/${rt.id}`, body);
      else await api.post('/routes', body);
      toast(t('Đã lưu tuyến'));
      void qc.invalidateQueries({ queryKey: ['routes'] });
      setRt(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const saveVeh = async () => {
    try {
      const body = { plate: veh.plate, name: veh.name, capacityNote: veh.capacityNote || null, active: veh.active ?? true };
      if (veh.id) await api.put(`/vehicles/${veh.id}`, body);
      else await api.post('/vehicles', body);
      toast(t('Đã lưu xe'));
      void qc.invalidateQueries({ queryKey: ['vehicles'] });
      setVeh(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const saveDrv = async () => {
    try {
      const body = { name: drv.name, phone: drv.phone || null, active: drv.active ?? true };
      if (drv.id) await api.put(`/drivers/${drv.id}`, body);
      else await api.post('/drivers', body);
      toast(t('Đã lưu tài xế'));
      void qc.invalidateQueries({ queryKey: ['drivers'] });
      setDrv(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <div>
      <PageHeader title={t('Tuyến, xe & tài xế')} />
      <Card
        className="mb-4"
        title={t('Tuyến giao')}
        actions={
          write && (
            <Button size="sm" data-tour="fleet-route-add" onClick={() => setRt({ name: '', active: true })}>
              <Plus size={14} /> {t('Thêm tuyến')}
            </Button>
          )
        }
      >
        <Table
          rows={routes.data ?? []}
          rowKey={(r) => r.id}
          onRow={write ? (r) => setRt(r) : undefined}
          empty={t('Chưa có tuyến. Chia khách theo tuyến để lập chuyến và xem báo cáo theo tuyến.')}
          columns={[
            { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono">{r.code}</span> },
            { key: 'n', header: t('Tuyến'), primary: true, render: (r) => r.name },
            { key: 'd', header: t('Tài xế'), render: (r) => r.driverName ?? '' },
            { key: 'v', header: t('Xe'), render: (r) => r.plate ?? '' },
            { key: 's', header: t('Điểm giao'), align: 'right', render: (r) => r.sites },
            { key: 'l', header: t('Lịch giao'), align: 'right', render: (r) => r.schedules },
            { key: 'a', header: '', render: (r) => (!r.active ? <Badge>{t('Ngừng')}</Badge> : null) },
          ]}
        />
      </Card>
      <div data-tour="fleet-cards" className="grid gap-4 lg:grid-cols-2">
        <Card
          title={t('Xe giao hàng')}
          actions={
            write && (
              <Button size="sm" onClick={() => setVeh({ plate: '', name: '', active: true })}>
                <Plus size={14} /> {t('Thêm xe')}
              </Button>
            )
          }
        >
          <Table
            rows={vehicles.data ?? []}
            rowKey={(r) => r.id}
            onRow={write ? (r) => setVeh(r) : undefined}
            columns={[
              { key: 'p', header: t('Biển số'), primary: true, render: (r) => <span className="font-mono">{r.plate}</span> },
              { key: 'n', header: t('Loại xe'), render: (r) => r.name },
              { key: 'c', header: t('Tải trọng'), render: (r) => r.capacityNote ?? '' },
              { key: 's', header: '', render: (r) => (!r.active ? <Badge>{t('Ngừng')}</Badge> : null) },
            ]}
          />
        </Card>
        <Card
          title={t('Tài xế')}
          actions={
            write && (
              <Button size="sm" onClick={() => setDrv({ name: '', active: true })}>
                <Plus size={14} /> {t('Thêm tài xế')}
              </Button>
            )
          }
        >
          <Table
            rows={drivers.data ?? []}
            rowKey={(r) => r.id}
            onRow={write ? (r) => setDrv(r) : undefined}
            columns={[
              { key: 'n', header: t('Họ tên'), primary: true, render: (r) => r.name },
              { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
              { key: 's', header: '', render: (r) => (!r.active ? <Badge>{t('Ngừng')}</Badge> : null) },
            ]}
          />
        </Card>
      </div>
      {rt && (
        <Modal open onClose={() => setRt(null)} title={rt.id ? t('Sửa tuyến') : t('Thêm tuyến')} footer={<Button onClick={() => void saveRt()} disabled={!rt.name?.trim()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Tên tuyến *')}>
              <Input autoFocus value={rt.name ?? ''} onChange={(e) => setRt({ ...rt, name: e.target.value })} />
            </Field>
            <Field label={t('Tài xế mặc định')}>
              <Select value={rt.driverId ?? ''} onChange={(e) => setRt({ ...rt, driverId: e.target.value })}>
                <option value="">{t('— Chưa chọn —')}</option>
                {(drivers.data ?? []).filter((d) => d.active || d.id === rt.driverId).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Xe mặc định')}>
              <Select value={rt.vehicleId ?? ''} onChange={(e) => setRt({ ...rt, vehicleId: e.target.value })}>
                <option value="">{t('— Chưa chọn —')}</option>
                {(vehicles.data ?? []).filter((v) => v.active || v.id === rt.vehicleId).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} - {v.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Ghi chú')}>
              <Input value={rt.note ?? ''} onChange={(e) => setRt({ ...rt, note: e.target.value })} />
            </Field>
            {rt.id && <Checkbox checked={rt.active} onChange={(v) => setRt({ ...rt, active: v })} label={t('Đang dùng')} />}
          </div>
        </Modal>
      )}
      {veh && (
        <Modal open onClose={() => setVeh(null)} title={veh.id ? t('Sửa xe') : t('Thêm xe')} footer={<Button onClick={() => void saveVeh()} disabled={!veh.plate?.trim() || !veh.name?.trim()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Biển số *')}>
              <Input autoFocus value={veh.plate ?? ''} onChange={(e) => setVeh({ ...veh, plate: e.target.value })} />
            </Field>
            <Field label={t('Loại xe *')}>
              <Input value={veh.name ?? ''} onChange={(e) => setVeh({ ...veh, name: e.target.value })} />
            </Field>
            <Field label={t('Tải trọng / ghi chú')}>
              <Input value={veh.capacityNote ?? ''} onChange={(e) => setVeh({ ...veh, capacityNote: e.target.value })} />
            </Field>
            {veh.id && <Checkbox checked={veh.active} onChange={(v) => setVeh({ ...veh, active: v })} label={t('Đang dùng')} />}
          </div>
        </Modal>
      )}
      {drv && (
        <Modal open onClose={() => setDrv(null)} title={drv.id ? t('Sửa tài xế') : t('Thêm tài xế')} footer={<Button onClick={() => void saveDrv()} disabled={!drv.name?.trim()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Họ tên *')}>
              <Input autoFocus value={drv.name ?? ''} onChange={(e) => setDrv({ ...drv, name: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={drv.phone ?? ''} onChange={(e) => setDrv({ ...drv, phone: e.target.value })} />
            </Field>
            {drv.id && <Checkbox checked={drv.active} onChange={(v) => setDrv({ ...drv, active: v })} label={t('Đang làm')} />}
          </div>
        </Modal>
      )}
    </div>
  );
}
