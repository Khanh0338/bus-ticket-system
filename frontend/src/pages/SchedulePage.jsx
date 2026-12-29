import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { tripApi } from "../api.js";
import Pager from "../components/Pager.jsx";
import PageHead from "../components/PageHead.jsx";
import { money } from "../lib/format.js";
import { duration, inputCls } from "../lib/day.js";

const PAGE_SIZE = 8;

// Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu
function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

// Gom các chuyến cùng tuyến + loại xe thành 1 dòng lịch trình
function buildRoutes(trips) {
  const routeMap = new Map();

  for (const trip of trips) {
    const key = `${trip.origin}|${trip.destination}|${trip.bus_type}`;
    const price = Number(trip.price);
    const current = routeMap.get(key);

    if (current) {
      current.km = current.km || trip.distance_km;
      current.minutes = current.minutes || trip.duration_minutes;
      current.price = Math.min(current.price, price);
      current.count += 1;
    } else {
      routeMap.set(key, {
        key,
        origin: trip.origin,
        destination: trip.destination,
        busType: trip.bus_type,
        km: trip.distance_km,
        minutes: trip.duration_minutes,
        price,
        count: 1,
      });
    }
  }

  return [...routeMap.values()];
}

// Nhóm các dòng trong trang hiện tại theo điểm đi
function groupByOrigin(rows) {
  const groups = new Map();

  for (const row of rows) {
    if (!groups.has(row.origin)) groups.set(row.origin, []);
    groups.get(row.origin).push(row);
  }

  return [...groups.entries()];
}

export default function SchedulePage() {
  const navigate = useNavigate();

  const [trips, setTrips] = useState(null);
  const [filters, setFilters] = useState({ from: "", to: "" });
  const [page, setPage] = useState(1);

  useEffect(() => {
    tripApi
      .search({})
      .then(setTrips)
      .catch(() => setTrips([]));
  }, []);

  useEffect(() => {
    setPage(1);
  }, [filters.from, filters.to]);

  const routes = useMemo(() => {
    const fromKey = normalizeText(filters.from);
    const toKey = normalizeText(filters.to);

    return buildRoutes(trips || [])
      .filter(
        (route) =>
          normalizeText(route.origin).includes(fromKey) &&
          normalizeText(route.destination).includes(toKey)
      )
      .sort(
        (a, b) =>
          a.origin.localeCompare(b.origin, "vi") ||
          a.destination.localeCompare(b.destination, "vi")
      );
  }, [trips, filters]);

  const currentRows = useMemo(
    () => routes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [routes, page]
  );

  const groups = useMemo(() => groupByOrigin(currentRows), [currentRows]);

  const handleSwap = () => {
    setFilters((prev) => ({ from: prev.to, to: prev.from }));
  };

  const openRoute = (route) => {
    navigate(
      `/?origin=${encodeURIComponent(route.origin)}&destination=${encodeURIComponent(
        route.destination
      )}`
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead
        eyebrow="Lịch trình"
        title="Các tuyến đang chạy"
        subtitle="Bấm vào một tuyến để xem giờ đi và đặt vé. Quãng đường và thời gian là ước tính."
      />

      <div className="flex gap-2 items-center mb-5">
        <input
          placeholder="Nhập điểm đi"
          value={filters.from}
          onChange={(e) => setFilters((prev) => ({ ...prev, from: e.target.value }))}
          className={inputCls + " flex-1 min-w-0"}
        />
        <button
          onClick={handleSwap}
          aria-label="Đổi chiều"
          className="border border-ink/15 rounded-full w-10 h-10 shrink-0 text-amber-dark"
        >
          ⇄
        </button>
        <input
          placeholder="Nhập điểm đến"
          value={filters.to}
          onChange={(e) => setFilters((prev) => ({ ...prev, to: e.target.value }))}
          className={inputCls + " flex-1 min-w-0"}
        />
      </div>

      <div className="hidden md:grid grid-cols-[1fr_120px_110px_150px_120px] gap-3 px-5 py-3 text-xs uppercase text-ink-60">
        <span>Tuyến xe</span>
        <span>Loại xe</span>
        <span>Quãng đường</span>
        <span>Thời gian</span>
        <span className="text-right">Giá từ</span>
      </div>

      {!trips && <p className="text-ink-60 text-sm">Đang tải...</p>}

      {trips && groups.length === 0 && (
        <p className="text-ink-60 text-sm">Không có tuyến phù hợp.</p>
      )}

      <div className="space-y-2">
        {groups.map(([origin, rows]) => (
          <div
            key={origin}
            className="bg-paper border border-ink/10 rounded-2xl divide-y divide-ink/5"
          >
            {rows.map((route) => (
              <button
                key={route.key}
                onClick={() => openRoute(route)}
                className="w-full text-left grid grid-cols-2 md:grid-cols-[1fr_120px_110px_150px_120px] gap-x-3 gap-y-1 px-5 py-2 text-sm hover:bg-paper-dim"
              >
                <span className="col-span-2 md:col-span-1 font-medium text-amber-dark">
                  {route.origin} - {route.destination}
                  <span className="text-xs text-ink-60 ml-2">
                    {route.count} chuyến
                  </span>
                </span>
                <span>{route.busType}</span>
                <span>{route.km ? `${route.km} km` : "—"}</span>
                <span>{duration(route.minutes)}</span>
                <span className="md:text-right font-mono">{money(route.price)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      {routes.length > PAGE_SIZE && (
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={routes.length}
          onPage={(nextPage) => {
            setPage(nextPage);
            window.scrollTo(0, 0);
          }}
        />
      )}
    </div>
  );
}