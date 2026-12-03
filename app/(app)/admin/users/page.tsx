'use client';
import { useState } from 'react';
import { Database, KeyRound, Plus, Power, RefreshCw, Save, Settings2, Trash2, UserPlus, X } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/hooks';
import { del, patch, post, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { Avatar, ErrorAlert, Field, Loading, Modal, Pagination, Panel, useAction } from '@/components/ui';

export default function UsersPage() {
  const { me } = useAuth();
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('');
  const [setup, setSetup] = useState(''); // 'pending' = akun SuperApps yang belum diberi unit
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const { data, meta, error, loading, reload } = useApi<any[]>(`/users${qs({ search: ds, dept, status, setup, page, perPage: 20 })}`);
  const [sel, setSel] = useState<string[]>([]);
  const [bulk, setBulk] = useState<{ departmentId: string; roleIds: string[]; mode: 'replace' | 'add' } | null>(null);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const pending = (u: any) => u.externalSource === 'superapps' && !u.departmentId && u.status === 'active';
  const toggleSel = (id: string) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const pageIds = data?.map((u) => u.id) ?? [];
  const allSel = pageIds.length > 0 && pageIds.every((id) => sel.includes(id));
  const { data: depts } = useApi<any[]>('/departments');
  const { data: roles } = useApi<any[]>('/roles');
  const [edit, setEdit] = useState<any>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<any>(null);
  const { busy, run } = useAction();
  const emailOk = edit && /^\S+@\S+\.\S+$/.test(edit.email ?? '');

  const save = async () => {
    // akun SuperApps: nama/email/jabatan/telepon mengikuti SuperApps → yang dikirim hanya pengaturan akses
    const access = { departmentId: edit.departmentId || (edit.id ? null : undefined), roleIds: edit.roleIds, isSuperAdmin: edit.isSuperAdmin };
    const body = edit.externalSource === 'superapps' ? access
      : { fullName: edit.fullName, email: edit.email, position: edit.position || undefined, phone: edit.phone || undefined, ...access };
    const r: any = await run('s', () => (edit.id ? patch(`/users/${edit.id}`, body) : post('/users', { ...body, password: edit.password || undefined })), 'Pengguna disimpan');
    if (r) { setEdit(null); if (r.tempPassword) setSecret(r.tempPassword); reload(); }
  };

  /** Atur unit & role untuk banyak pengguna sekaligus (mis. setelah sinkron SuperApps). */
  const applyBulk = async () => {
    if (!bulk) return;
    const targets = (data ?? []).filter((u) => sel.includes(u.id));
    let done = 0; const failed: string[] = [];
    for (const u of targets) {
      setBulkProgress(`${done + 1}/${targets.length}`);
      const current = u.userRoles.map((r: any) => r.role.id);
      const roleIds = bulk.roleIds.length ? (bulk.mode === 'add' ? Array.from(new Set([...current, ...bulk.roleIds])) : bulk.roleIds) : undefined;
      const body: any = {};
      if (bulk.departmentId) body.departmentId = bulk.departmentId;
      if (roleIds) body.roleIds = roleIds;
      try { if (Object.keys(body).length) await patch(`/users/${u.id}`, body); done++; } catch { failed.push(u.fullName); }
    }
    setBulkProgress(null); setBulk(null); setSel([]); reload();
    await run('bulk', async () => { if (failed.length) throw new Error(`Gagal untuk: ${failed.join(', ')}`); }, `${done} pengguna diperbarui`);
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Pengguna</h1><p className="lead">Kelola akun, unit, dan role. Akun SuperApps tersinkron otomatis tanpa hak akses — unit, role approver, dan Super Admin diatur di sini. Pengguna yang dihapus diarsipkan agar jejak audit tetap utuh.</p></div>
        <div className="page-actions"><button className="btn primary" onClick={() => setEdit({ fullName: '', email: '', position: '', phone: '', departmentId: '', roleIds: [], isSuperAdmin: false, password: '' })}><UserPlus />Tambah pengguna</button></div>
      </div>
      <SuperappsBar onSynced={reload} onShowPending={() => { setSetup('pending'); setStatus(''); setPage(1); setSel([]); }} />
      <Panel flat bodyClass="tight">
        <div className="panel-body row wrap" style={{ borderBottom: '1px solid var(--line-soft)' }}>
          <input className="input" style={{ maxWidth: 300 }} placeholder="Cari nama, email, username, jabatan…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <select className="select" style={{ width: 200 }} value={dept} onChange={(e) => { setDept(e.target.value); setPage(1); }}><option value="">Semua unit</option>{depts?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <select className="select" style={{ width: 150 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Semua status</option><option value="active">Aktif</option><option value="disabled">Nonaktif</option></select>
          <select className="select" style={{ width: 210 }} value={setup} onChange={(e) => { setSetup(e.target.value); setPage(1); setSel([]); }}><option value="">Semua akun</option><option value="pending">Perlu diatur (belum ada unit)</option></select>
        </div>
        {sel.length > 0 && (
          <div className="panel-body row wrap" style={{ borderBottom: '1px solid var(--line-soft)', background: 'var(--ion-soft, #e3eff3)' }}>
            <b className="small">{sel.length} pengguna dipilih</b>
            <button className="btn sm primary" onClick={() => setBulk({ departmentId: '', roleIds: [], mode: 'replace' })}><Settings2 />Atur unit & role</button>
            <button className="btn sm ghost" onClick={() => setSel([])}><X />Batal pilih</button>
          </div>
        )}
        <ErrorAlert error={error} />
        {loading && !data ? <div className="panel-body"><Loading /></div> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th style={{ width: 34 }}><input type="checkbox" aria-label="Pilih semua di halaman ini" checked={allSel} onChange={() => setSel(allSel ? sel.filter((id) => !pageIds.includes(id)) : Array.from(new Set([...sel, ...pageIds])))} /></th><th>Pengguna</th><th className="hide-sm">Unit & jabatan</th><th>Role</th><th>Status</th><th className="hide-sm">Login terakhir</th><th /></tr></thead>
            <tbody>{data?.map((u) => (
              <tr key={u.id}>
                <td><input type="checkbox" aria-label={`Pilih ${u.fullName}`} checked={sel.includes(u.id)} onChange={() => toggleSel(u.id)} /></td>
                <td><span className="row"><Avatar name={u.fullName} src={u.photoUrl} /><span><b>{u.fullName}</b>{u.isSuperAdmin && <span className="badge tone-violet" style={{ marginLeft: 6, height: 20 }}>Super Admin</span>}<br /><span className="tiny muted">{u.email}{u.username ? ` · @${u.username}` : ''}</span>{u.externalSource === 'superapps' && <span className="badge tone-steel" style={{ marginLeft: 6, height: 18 }}>SuperApps</span>}{pending(u) && <span className="badge tone-warn" style={{ marginLeft: 6, height: 18 }}>Perlu diatur</span>}</span></span></td>
                <td className="small hide-sm">{u.department?.name ?? '—'}<br /><span className="tiny muted">{u.position}</span></td>
                <td><div className="row wrap" style={{ gap: 4 }}>{u.userRoles.map((r: any) => <span key={r.role.id} className="badge tone-ion" style={{ height: 20, fontSize: 11 }}>{r.role.name}</span>)}</div></td>
                <td><span className={`badge ${u.status === 'active' ? 'tone-ok' : 'tone-muted'}`}><span className="pip" />{u.status === 'active' ? 'Aktif' : 'Nonaktif'}</span></td>
                <td className="small muted hide-sm">{timeAgo(u.lastLoginAt)}</td>
                <td className="r nowrap">
                  <button className="btn sm" onClick={() => setEdit({ ...u, departmentId: u.departmentId ?? '', roleIds: u.userRoles.map((r: any) => r.role.id) })}>Ubah</button>
                  {u.id !== me?.id && <>
                    <button className="btn ghost sm icon" title="Reset kata sandi" onClick={async () => { const r: any = await run('rp', () => post(`/users/${u.id}/reset-password`, {})); if (r?.tempPassword) setSecret(r.tempPassword); }}><KeyRound /></button>
                    <button className="btn ghost sm icon" title={u.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'} onClick={async () => { if (await run('st', () => post(`/users/${u.id}/${u.status === 'active' ? 'disable' : 'enable'}`), u.status === 'active' ? 'Akun dinonaktifkan' : 'Akun diaktifkan')) reload(); }}><Power /></button>
                    <button className="btn ghost sm icon" title="Hapus" onClick={() => setConfirm(u)}><Trash2 /></button>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Panel>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Ubah pengguna' : 'Tambah pengguna'}
        footer={<><button className="btn ghost" onClick={() => setEdit(null)}>Batal</button><button className="btn primary" disabled={!edit || edit.fullName.trim().length < 2 || !emailOk || (edit.password && edit.password.length < 8) || !!busy} onClick={save}><Save />Simpan</button></>}>
        {edit && (
          <div className="form-grid">
            {edit.externalSource === 'superapps' && (
              <div className="alert info full"><Database /><span>Akun SuperApps: nama, email, jabatan, telepon, kata sandi, dan status aktif mengikuti SuperApps. Yang diatur di sini adalah <b>unit, role (termasuk role approver), dan Super Admin</b> — tidak akan ditimpa sinkronisasi.</span></div>
            )}
            <Field label="Nama lengkap" required className="full"><input className="input" value={edit.fullName} disabled={edit.externalSource === 'superapps'} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} /></Field>
            <Field label="Email" required error={edit.email && !emailOk ? 'Format email belum benar' : null} className="full"><input className="input" type="email" value={edit.email} disabled={edit.externalSource === 'superapps'} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Unit"><select className="select" value={edit.departmentId} onChange={(e) => setEdit({ ...edit, departmentId: e.target.value })}><option value="">—</option>{depts?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Jabatan"><input className="input" value={edit.position ?? ''} disabled={edit.externalSource === 'superapps'} onChange={(e) => setEdit({ ...edit, position: e.target.value })} /></Field>
            <Field label="Telepon"><input className="input" value={edit.phone ?? ''} disabled={edit.externalSource === 'superapps'} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            {!edit.id && <Field label="Kata sandi awal" hint="Kosongkan untuk dibuatkan otomatis" error={edit.password && edit.password.length < 8 ? 'Minimal 8 karakter' : null}><input className="input" type="password" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>}
            <Field label="Role" className="full" hint="Role approver (mis. Team Lead, Manajer, Direktur) dipakai alur approval yang menunjuk approver berdasarkan role.">
              <div className="row wrap">{roles?.map((r) => (
                <button type="button" key={r.id} className={`chip ${edit.roleIds.includes(r.id) ? 'on' : ''}`} onClick={() => setEdit({ ...edit, roleIds: edit.roleIds.includes(r.id) ? edit.roleIds.filter((x: string) => x !== r.id) : [...edit.roleIds, r.id] })}>{r.name}</button>
              ))}</div>
            </Field>
            {me?.isSuperAdmin && <label className="check full"><input type="checkbox" checked={!!edit.isSuperAdmin} onChange={(e) => setEdit({ ...edit, isSuperAdmin: e.target.checked })} />Super Admin (akses penuh ke seluruh modul)</label>}
          </div>
        )}
      </Modal>
      <Modal open={!!bulk} onClose={() => !bulkProgress && setBulk(null)} title={`Atur ${sel.length} pengguna`}
        footer={<><button className="btn ghost" disabled={!!bulkProgress} onClick={() => setBulk(null)}>Batal</button><button className="btn primary" disabled={!bulk || (!bulk.departmentId && !bulk.roleIds.length) || !!bulkProgress} onClick={applyBulk}>{bulkProgress ? <><span className="spinner" />{bulkProgress}</> : <><Save />Terapkan</>}</button></>}>
        {bulk && (
          <div className="form-grid">
            <Field label="Unit" className="full" hint="Kosongkan bila unit tidak diubah."><select className="select" value={bulk.departmentId} onChange={(e) => setBulk({ ...bulk, departmentId: e.target.value })}><option value="">— tidak diubah —</option>{depts?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Role" className="full" hint="Kosongkan bila role tidak diubah.">
              <div className="row wrap">{roles?.map((r) => (
                <button type="button" key={r.id} className={`chip ${bulk.roleIds.includes(r.id) ? 'on' : ''}`} onClick={() => setBulk({ ...bulk, roleIds: bulk.roleIds.includes(r.id) ? bulk.roleIds.filter((x) => x !== r.id) : [...bulk.roleIds, r.id] })}>{r.name}</button>
              ))}</div>
            </Field>
            {bulk.roleIds.length > 0 && (
              <div className="full row wrap" style={{ gap: 16 }}>
                <label className="check"><input type="radio" checked={bulk.mode === 'replace'} onChange={() => setBulk({ ...bulk, mode: 'replace' })} />Ganti role yang ada</label>
                <label className="check"><input type="radio" checked={bulk.mode === 'add'} onChange={() => setBulk({ ...bulk, mode: 'add' })} />Tambahkan ke role yang ada</label>
              </div>
            )}
          </div>
        )}
      </Modal>
      <Modal open={!!secret} onClose={() => setSecret(null)} title="Kata sandi sementara" footer={<button className="btn primary" onClick={() => { navigator.clipboard?.writeText(secret!); setSecret(null); }}>Salin & tutup</button>}>
        <div className="stack"><p className="ink2">Berikan kata sandi ini secara aman kepada pengguna. Kata sandi hanya ditampilkan sekali.</p><div className="input num" style={{ display: 'flex', alignItems: 'center', fontSize: 18, letterSpacing: '.05em' }}>{secret}</div></div>
      </Modal>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Hapus pengguna?"
        footer={<><button className="btn ghost" onClick={() => setConfirm(null)}>Batal</button><button className="btn bad" onClick={async () => { if (await run('d', () => del(`/users/${confirm.id}`), 'Pengguna dihapus')) { setConfirm(null); reload(); } }}><Trash2 />Hapus</button></>}>
        <p className="ink2">{confirm?.fullName} tidak lagi dapat masuk. Riwayat request, approval, dan audit tetap tersimpan.</p>
      </Modal>
    </>
  );
}

/** Status koneksi database SuperApps + tombol sinkron manual (tampil hanya bila koneksi diatur). */
function SuperappsBar({ onSynced, onShowPending }: { onSynced: () => void; onShowPending: () => void }) {
  const { data: st, reload } = useApi<any>('/admin/superapps');
  const { busy, run } = useAction();
  if (!st?.enabled) return null;
  const sync = async () => {
    const r: any = await run('sync', () => post('/admin/superapps/sync', {}), 'Sinkronisasi SuperApps selesai');
    if (r) { reload(); onSynced(); }
  };
  return (
    <div className={`alert ${st.reachable ? 'info' : 'warn'}`} style={{ marginBottom: 14, alignItems: 'center' }}>
      <Database />
      <span className="grow">
        <b>SuperApps</b>{' '}
        {st.reachable ? `terhubung · ${st.sourceUsers} user di sumber` : `tidak dapat dihubungi${st.error ? ` (${st.error})` : ''}`}
        {' · '}{st.localActive}/{st.localUsers} aktif di Digital Office
        {st.last && <> · sinkron terakhir {timeAgo(st.last.at)}{st.last.ok ? `: ${st.last.message}` : ` gagal: ${st.last.message}`}</>}
        {st.syncMinutes > 0 && <span className="muted"> · otomatis tiap {st.syncMinutes} menit</span>}
        <span className="muted"> · sinkron hanya membawa data akun; unit & role diatur di halaman ini</span>
      </span>
      {st.pendingSetup > 0 && <button className="btn sm" onClick={onShowPending}><Settings2 />{st.pendingSetup} perlu diatur</button>}
      <button className="btn sm" disabled={busy === 'sync' || st.running || !st.reachable} onClick={sync}><RefreshCw />{busy === 'sync' || st.running ? 'Menyinkron…' : 'Sinkron sekarang'}</button>
    </div>
  );
}
