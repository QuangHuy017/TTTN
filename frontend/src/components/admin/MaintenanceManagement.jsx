import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Wrench } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { apiRequest } from '../../services/api.js';

const labels = { open: 'Chờ xử lý', in_progress: 'Đang xử lý', completed: 'Hoàn thành' };
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const headers = token => ({ Authorization: 'Bearer ' + token });
const path = '/admin/maintenance';
const emptyList = { data: [], pagination: { pages: 0, total: 0 } };

function CreateTicket({ token, onClose, onSaved }) {
  const [search, setSearch] = useState('');
  const [devices, setDevices] = useState([]);
  const [device, setDevice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lookupError, setLookupError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLookupError(false);
    const timer = setTimeout(() => {
      apiRequest('/admin/devices?' + new URLSearchParams({ q: search }), { headers: headers(token), signal: controller.signal })
        .then(({ data }) => setDevices(data))
        .catch(err => { if (err.name !== 'AbortError') setLookupError(true); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, token]);

  async function save(event) {
    event.preventDefault();
    if (!device || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await apiRequest(path, {
        method: 'POST', headers: headers(token),
        body: JSON.stringify({ device: device._id, quantity: Number(fields.get('quantity')), source: fields.get('source'), damage: fields.get('damage') }),
      });
      onSaved('Đã lập phiếu yêu cầu bảo trì.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const options = device && !devices.some(item => item._id === device._id) ? [device, ...devices] : devices;
  return (
    <Modal title="Lập phiếu yêu cầu bảo trì" onClose={() => { if (!busy) onClose(); }}>
      <form className="maintenance-form" onSubmit={save}>
        <fieldset disabled={busy}>
          <label>Tìm thiết bị<input value={search} maxLength={100} onChange={event => setSearch(event.target.value)} placeholder="Tên hoặc mã tài sản" /></label>
          <label>Thiết bị
            <select required value={device?._id ?? ''} onChange={event => setDevice(options.find(item => item._id === event.target.value) ?? null)}>
              <option value="">{loading ? 'Đang tải thiết bị…' : 'Chọn thiết bị'}</option>
              {options.map(item => <option value={item._id} key={item._id}>{item.name} · {item.assetCode}</option>)}
            </select>
          </label>
          {lookupError && <p role="alert">Chưa tải được thiết bị. Hãy thử tìm theo tên hoặc mã.</p>}
          {device && <p>Trong kho: {device.stockQuantity} · Đang cách ly: {device.maintenanceQuantity ?? 0}</p>}
          <label>Nguồn thiết bị
            <select name="source" defaultValue="stock">
              <option value="stock">Phát hiện hỏng trong kho</option>
              <option value="quarantine">Đã cách ly khi nhận trả hoặc kiểm tra</option>
            </select>
          </label>
          <label>Số lượng<input required name="quantity" type="number" min="1" max="1000000" step="1" defaultValue="1" /></label>
          <label>Mô tả hư hỏng<textarea name="damage" rows="3" required maxLength={1000} /></label>
        </fieldset>
        {error && <p className="adm-error" role="alert">{error}</p>}
        <div className="adm-dialog-actions">
          <button type="button" className="adm-secondary" disabled={busy} onClick={onClose}>Đóng</button>
          <button className="adm-primary" disabled={!device || busy}>{busy ? 'Đang lưu…' : 'Lập phiếu'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TicketDetails({ ticket, user, token, assignees, onClose, onSaved }) {
  const closed = ticket.status === 'completed';
  const admin = user.role === 'admin';
  const canWork = !closed && ticket.assignedTo && (admin || ticket.assignedTo._id === user._id);
  const [status, setStatus] = useState('in_progress');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event, assignment) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const body = Object.fromEntries(fields);
    if (!assignment) {
      if (body.cost === '') delete body.cost;
      if (body.cost !== undefined) body.cost = Number(body.cost);
      if (body.restoredQuantity !== undefined) body.restoredQuantity = Number(body.restoredQuantity);
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest(path + '/' + ticket._id + (assignment ? '/assignee' : ''), {
        method: 'PATCH', headers: headers(token), body: JSON.stringify(body),
      });
      onSaved(assignment ? 'Đã phân công nhân viên.' : 'Đã cập nhật phiếu bảo trì.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <Modal title={'Phiếu bảo trì #' + ticket._id.slice(-8).toUpperCase()} onClose={() => { if (!busy) onClose(); }}>
      <div className="maintenance-detail">
        <h3>{ticket.device?.name || 'Thiết bị đã xóa'} · {ticket.quantity} thiết bị</h3>
        <dl>
          <dt>Trạng thái</dt><dd>{labels[ticket.status]}</dd>
          <dt>Người lập</dt><dd>{ticket.reportedBy?.fullName || '—'}</dd>
          <dt>Phụ trách</dt><dd>{ticket.assignedTo?.fullName || 'Chưa phân công'}</dd>
          <dt>Hư hỏng</dt><dd>{ticket.damage}</dd>
          {ticket.work && <><dt>Nội dung sửa chữa</dt><dd>{ticket.work}</dd></>}
          <dt>Chi phí đã ghi</dt><dd>{ticket.cost == null ? '—' : money.format(ticket.cost)}</dd>
          {closed && <>
            <dt>Tình trạng sau sửa chữa</dt><dd>{ticket.conditionAfter}</dd>
            <dt>Kết quả</dt><dd>Nhập lại kho: {ticket.restoredQuantity} · Loại khỏi kho: {ticket.quantity - ticket.restoredQuantity}</dd>
            <dt>Hoàn thành</dt><dd>{date.format(new Date(ticket.completedAt))}{ticket.completedBy?.fullName ? ' · ' + ticket.completedBy.fullName : ''}</dd>
          </>}
        </dl>
        {admin && !closed && (
          <form className="maintenance-form" onSubmit={event => submit(event, true)}>
            <label>Phân công nhân viên
              <select name="assignedTo" required defaultValue={ticket.assignedTo?._id || ''} disabled={busy}>
                <option value="">Chọn nhân viên đang hoạt động</option>
                {assignees.map(staff => <option key={staff._id} value={staff._id}>{staff.fullName}</option>)}
              </select>
            </label>
            <button className="adm-secondary" disabled={busy || !assignees.length}>Lưu phân công</button>
          </form>
        )}
        {canWork && (
          <form className="maintenance-form" onSubmit={event => submit(event, false)}>
            <fieldset disabled={busy}>
              <label>Trạng thái xử lý
                <select name="status" value={status} onChange={event => setStatus(event.target.value)}>
                  <option value="in_progress">Đang xử lý</option>
                  {ticket.status === 'in_progress' && <option value="completed">Hoàn thành</option>}
                </select>
              </label>
              <label>Nội dung sửa chữa<textarea name="work" defaultValue={ticket.work ?? ''} required={status === 'completed'} rows="4" maxLength={2000} /></label>
              <label>Chi phí sửa chữa (VND)<input name="cost" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" defaultValue={ticket.cost ?? ''} /></label>
              {status === 'completed' && <>
                <label>Số lượng đạt yêu cầu để nhập lại kho<input name="restoredQuantity" type="number" min="0" max={ticket.quantity} step="1" required defaultValue={ticket.quantity} /></label>
                <label>Tình trạng sau sửa chữa<textarea name="conditionAfter" rows="3" required maxLength={500} /></label>
                <p>Số còn lại sẽ được loại khỏi kho sau khi hoàn thành phiếu.</p>
              </>}
            </fieldset>
            <button className="adm-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu kết quả bảo trì'}</button>
          </form>
        )}
        {error && <p className="adm-error" role="alert">{error}</p>}
        <div className="adm-dialog-actions"><button className="adm-secondary" onClick={onClose} disabled={busy}>Đóng</button></div>
      </div>
    </Modal>
  );
}

export default function MaintenanceManagement({ user, token, refresh }) {
  const [params, setParams] = useSearchParams();
  const device = params.get('device') || '';
  const [records, setRecords] = useState(emptyList);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [assignees, setAssignees] = useState([]);
  const [assigneeError, setAssigneeError] = useState(false);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page, status, mine });
    if (device) query.set('device', device);
    setLoading(true);
    setError('');
    apiRequest(path + '?' + query, { headers: headers(token), signal: controller.signal })
      .then(result => {
        setRecords(result);
        if (page > 1 && page > result.pagination.pages) setPage(Math.max(1, result.pagination.pages));
      })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, page, status, mine, device, refresh, revision]);

  useEffect(() => {
    if (user.role !== 'admin') return;
    const controller = new AbortController();
    setAssigneeError(false);
    apiRequest(path + '/assignees', { headers: headers(token), signal: controller.signal })
      .then(({ data }) => setAssignees(data))
      .catch(err => { if (err.name !== 'AbortError') setAssigneeError(true); });
    return () => controller.abort();
  }, [user.role, token, refresh]);

  function history(id) {
    setPage(1);
    setStatus('');
    setMine(false);
    setParams(id ? { device: id } : {});
  }

  function saved(message) {
    setDialog(null);
    setNotice(message);
    setRevision(value => value + 1);
  }

  return (
    <>
      {notice && <p className="adm-success" role="status">{notice}</p>}
      {assigneeError && <p className="adm-error" role="alert">Chưa tải được danh sách nhân viên. Hãy nhấn Làm mới.</p>}
      <section className="adm-panel adm-list">
        <div className="adm-panel-heading">
          <div><h2>{device ? 'Lịch sử bảo trì thiết bị' : 'Phiếu bảo trì'}</h2><p>{records.pagination.total} phiếu</p></div>
          <button className="adm-primary" onClick={() => setDialog('create')}><Plus size={16} /> Lập phiếu bảo trì</button>
        </div>
        <div className="adm-filters maintenance-filters">
          <label>Trạng thái<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {user.role === 'staff' && <label><input type="checkbox" checked={mine} onChange={event => { setMine(event.target.checked); setPage(1); }} /> Phiếu được giao cho tôi</label>}
          {device && <button className="adm-secondary" onClick={() => history('')}>Xem tất cả thiết bị</button>}
        </div>
        {loading ? <div className="adm-empty" role="status">Đang tải phiếu bảo trì…</div> : error ? (
          <div className="adm-empty" role="alert">{error}</div>
        ) : records.data.length === 0 ? (
          <div className="adm-empty"><Wrench size={28} /><h3>Chưa có phiếu phù hợp</h3></div>
        ) : (
          <div className="adm-table-wrap"><table>
            <thead><tr>{['Phiếu / Thiết bị', 'Số lượng', 'Phụ trách', 'Trạng thái', 'Chi phí', 'Thao tác'].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{records.data.map(ticket => (
              <tr key={ticket._id}>
                <td><strong>{ticket.device?.name || 'Thiết bị đã xóa'}</strong><small>#{ticket._id.slice(-8).toUpperCase()} · {date.format(new Date(ticket.createdAt))}</small></td>
                <td>{ticket.quantity}</td>
                <td>{ticket.assignedTo?.fullName || 'Chưa phân công'}</td>
                <td><span className={'adm-badge ' + ({ open: 'pending', in_progress: 'borrowed', completed: 'completed' })[ticket.status]}>{labels[ticket.status]}</span></td>
                <td>{ticket.cost == null ? '—' : money.format(ticket.cost)}</td>
                <td><div className="adm-device-actions"><button className="adm-edit" onClick={() => setDialog(ticket)}>Chi tiết</button>
                  {!device && ticket.device && <button className="adm-edit" onClick={() => history(ticket.device._id)}>Lịch sử</button>}</div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {records.pagination.pages > 1 && <div className="adm-pagination">
          <span>Trang {page} / {records.pagination.pages}</span>
          <div><button disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Trước</button>
            <button disabled={loading || page >= records.pagination.pages} onClick={() => setPage(page + 1)}>Sau</button></div>
        </div>}
      </section>
      {dialog === 'create' && <CreateTicket token={token} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog && dialog !== 'create' && <TicketDetails ticket={dialog} user={user} token={token} assignees={assignees} onClose={() => setDialog(null)} onSaved={saved} />}
    </>
  );
}
