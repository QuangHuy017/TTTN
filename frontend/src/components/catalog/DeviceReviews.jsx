import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Star } from 'lucide-react';
import { apiRequest } from '../../services/api.js';

const stars = [1, 2, 3, 4, 5];
const dateFormat = new Intl.DateTimeFormat('vi-VN');

export default function DeviceReviews({ deviceId }) {
  const sectionRef = useRef(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#danh-gia') sectionRef.current?.scrollIntoView();
  }, [hash]);

  const token = sessionStorage.getItem('techrental-access-token');
  const path = '/devices/' + deviceId + '/reviews';
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    apiRequest(path + '?page=' + page, { signal: controller.signal })
      .then(setResult)
      .catch(error => {
        if (error.name !== 'AbortError') setLoadError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, page, refresh]);

  async function submit(event) {
    event.preventDefault();
    if (!rating || !comment.trim() || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest(path, {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      setFeedback({ message: 'Đã lưu đánh giá của bạn.' });
      setPage(1);
      setRefresh(value => value + 1);
    } catch (error) {
      const messages = {
        401: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
        403: 'Chỉ tài khoản khách hàng mới có thể gửi đánh giá.',
      };
      setFeedback({ error: true, signIn: error.status === 401, message: messages[error.status] || 'Chưa lưu được đánh giá. Vui lòng thử lại.' });
    } finally {
      setSaving(false);
    }
  }

  const signIn = <Link to="/dang-nhap" state={{ reviewDeviceId: deviceId }}>Đăng nhập</Link>;

  return (
    <section ref={sectionRef} className="panel device-reviews" id="danh-gia" aria-labelledby="device-reviews-title">
      <h2 id="device-reviews-title">Đánh giá sản phẩm</h2>
      {result?.total > 0 && <p className="device-review-summary"><Star aria-hidden="true" size={18} /> <strong>{result.average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}/5</strong> · {result.total} đánh giá</p>}

      {token ? (
        <form onSubmit={submit}>
          <fieldset disabled={saving}>
            <legend>Chấm sao</legend>
            <div className="device-review-stars">
              {stars.map(value => (
                <label key={value}>
                  <input type="radio" name="review-rating" aria-label={value + ' sao'} value={value} checked={rating === value} onChange={() => setRating(value)} required />
                  <Star size={27} aria-hidden="true" fill={value <= rating ? 'currentColor' : 'none'} />
                </label>
              ))}
            </div>
            <label htmlFor="device-review-comment">Bình luận</label>
            <textarea id="device-review-comment" required rows={4} maxLength={1000} value={comment} onChange={event => setComment(event.target.value)} />
            <button className="button" disabled={!rating || !comment.trim()}>{saving ? 'Đang lưu…' : 'Lưu đánh giá'}</button>
          </fieldset>
          {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message} {feedback.signIn && signIn}</p>}
        </form>
      ) : <p>{signIn} để chấm sao và bình luận.</p>}

      {loading ? <p role="status">Đang tải đánh giá…</p> : loadError ? (
        <p role="alert">Chưa tải được đánh giá. <button type="button" onClick={() => setRefresh(value => value + 1)}>Thử lại</button></p>
      ) : result?.total ? (
        <>
          <ul className="device-review-list">
            {result.data.map(review => (
              <li key={review.id}>
                <div><strong>{review.authorName}</strong><span>{review.rating}/5 sao</span><time dateTime={review.updatedAt}>{dateFormat.format(new Date(review.updatedAt))}</time></div>
                <p>{review.comment}</p>
              </li>
            ))}
          </ul>
          {(page > 1 || result.hasNextPage) && (
            <nav className="device-review-pages" aria-label="Trang đánh giá">
              <button className="button" type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
              <button className="button" type="button" disabled={!result.hasNextPage} onClick={() => setPage(page + 1)}>Trang sau</button>
            </nav>
          )}
        </>
      ) : <p>Chưa có đánh giá cho thiết bị này.</p>}
    </section>
  );
}
