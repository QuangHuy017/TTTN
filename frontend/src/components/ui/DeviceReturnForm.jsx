import { useState } from 'react';
import { apiRequest } from '../../services/api.js';

const date = value => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export const missingQuantity = receipt => receipt.expectedQuantity - receipt.goodQuantity - receipt.damagedQuantity;

export function ReturnReceipts({ receipts = [] }) {
  if (!receipts.length) return null;
  return (
    <section className="return-receipts" aria-label="Phiếu trả đã xác nhận">
      <h3>Phiếu trả đã xác nhận</h3>
      {receipts.map(receipt => (
        <article key={receipt._id}>
          <strong>#{receipt._id.slice(-8).toUpperCase()}</strong>
          <small>{date(receipt.confirmedAt)}{receipt.confirmedBy?.fullName ? ' · ' + receipt.confirmedBy.fullName : ''}</small>
          <p>Đạt: {receipt.goodQuantity} · Có sai lệch: {receipt.damagedQuantity} · Còn thiếu sau lần trả: {missingQuantity(receipt)}</p>
          {receipt.notes && <p>{receipt.notes}</p>}
        </article>
      ))}
    </section>
  );
}

export default function DeviceReturnForm({ request, draft, onDraft, onClose, onConfirmed, busy, setBusy }) {
  const outstanding = request.quantity - (request.returnedQuantity ?? 0);
  const [good, setGood] = useState(draft?.goodQuantity ?? outstanding);
  const [damaged, setDamaged] = useState(draft?.damagedQuantity ?? 0);
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [editing, setEditing] = useState(!draft);
  const [error, setError] = useState('');
  const missing = outstanding - Number(good) - Number(damaged);
  const path = '/admin/requests/' + request._id + '/';

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const token = sessionStorage.getItem('techrental-access-token');
    try {
      const body = editing
        ? { goodQuantity: Number(good), damagedQuantity: Number(damaged), notes, previousDraft: draft?._id }
        : { receiptId: draft._id };
      const result = await apiRequest(path + (editing ? 'return-draft' : 'return'), {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      });
      if (editing) {
        onDraft(result.data);
        setEditing(false);
      } else {
        onConfirmed(result.data, result.data.status === 'completed'
          ? 'Đã xác nhận phiếu trả và hoàn thành đơn thuê.'
          : 'Đã xác nhận phiếu trả. Đơn còn thiết bị chưa được trả.');
      }
    } catch (err) {
      setError(err.status === 401 ? 'Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ReturnReceipts receipts={request.returnReceipts} />
      <form className="return-inspection" onSubmit={submit}>
        <p>Còn phải trả <strong>{outstanding}</strong> thiết bị.</p>
        {editing ? (
          <fieldset disabled={busy}>
            <legend>Kiểm tra thiết bị trả</legend>
            <label>Số lượng đạt yêu cầu<input type="number" min="0" max={outstanding} step="1" required value={good} onChange={event => setGood(event.target.value)} /></label>
            <label>Số lượng có sai lệch tình trạng<input type="number" min="0" max={outstanding} step="1" required value={damaged} onChange={event => setDamaged(event.target.value)} /></label>
            <label className="adm-request-reason">Ghi chú kiểm tra<textarea rows={3} maxLength={1000} required={missing > 0 || Number(damaged) > 0} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Mô tả hư hỏng, phụ kiện thiếu hoặc thiết bị chưa trả" /></label>
            {missing < 0 ? <p role="alert">Số lượng nhận vượt số lượng còn phải trả.</p> : <p>Số lượng còn thiếu sau lần trả này: <strong>{missing}</strong></p>}
          </fieldset>
        ) : (
          <div className="return-draft">
            <strong>Phiếu #{draft._id.slice(-8).toUpperCase()} · Chờ xác nhận</strong>
            <p>Đạt: {draft.goodQuantity} · Có sai lệch: {draft.damagedQuantity} · Còn thiếu: {missingQuantity(draft)}</p>
            {draft.notes && <p>{draft.notes}</p>}
            <p>Thiết bị đạt yêu cầu sẽ được nhập lại kho. Thiết bị có sai lệch được giữ để kiểm tra hoặc bảo trì. Phần còn thiếu tiếp tục nằm trên đơn thuê.</p>
          </div>
        )}
        {error && <p className="adm-error" role="alert">{error}</p>}
        <div className="adm-dialog-actions">
          <button type="button" className="adm-secondary" disabled={busy} onClick={onClose}>Đóng</button>
          {!editing && <button type="button" className="adm-secondary" disabled={busy} onClick={() => setEditing(true)}>Sửa phiếu</button>}
          <button className="adm-primary" disabled={busy || editing && (missing < 0 || missing === outstanding)}>
            {busy ? 'Đang xử lý…' : editing ? 'Lưu phiếu trả' : 'Xác nhận trả thiết bị'}
          </button>
        </div>
      </form>
    </>
  );
}
