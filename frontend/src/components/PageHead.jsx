import React from "react";
import { Link, useNavigate } from "react-router-dom";

// Đầu trang con: nút quay lại, nhãn vai trò, tiêu đề, khu vực nút bên phải
// useHistory: quay đúng trang vừa đứng; nếu mở thẳng bằng đường dẫn thì đi tới `back`
export default function PageHead({ back, backLabel = "Quay lại", useHistory, eyebrow, title, subtitle, right }) {
  const navigate = useNavigate();
  const canGoBack = useHistory && window.history.state?.idx > 0;
  const goBack = (e) => { if (canGoBack) { e.preventDefault(); navigate(-1); } };
  return (
    <div className="mb-6">
      {back && <Link to={back} onClick={goBack} className="text-sm text-ink-60 hover:text-amber-dark">← {canGoBack ? "Quay lại" : backLabel}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-3 mt-2">
        <div>
          {eyebrow && <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">{eyebrow}</p>}
          <h1 className="font-display text-3xl font-semibold">{title}</h1>
          {subtitle && <p className="text-sm text-ink-60 mt-1">{subtitle}</p>}
        </div>
        {right}
      </div>
    </div>
  );
}
