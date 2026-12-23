import math
from datetime import datetime
from typing import Any

from flask import jsonify, request

from database import connect, rows_to_dicts
from fleet_backend.common import (
    PERIODS,
    VEHICLE_PERIODS,
    calculate_percentage_change,
    get_total_vehicle_investment,
    period_bounds,
    period_date_bounds,
    period_start,
    require_auth,
    rpc_payload,
    rpc_response,
    serialize_vehicle_row,
    sum_amount,
    to_iso_datetime,
    vehicle_period_bounds,
    vehicle_period_start,
)
from fleet_backend.server import app

@app.get("/api/analytics/summary")
@require_auth({"analyst"})
def analytics_summary(user):
    period = request.args.get("period", "all_time")
    start_date_str = request.args.get("startDate")
    end_date_str = request.args.get("endDate")
    if period not in PERIODS:
        return jsonify({"error": "Invalid period"}), 400
    current_start, current_end, previous_start, previous_end = period_date_bounds(period, start_date_str, end_date_str)
    with connect() as conn:
        current_revenue = sum_amount(conn, "credit", start=current_start, end=current_end)
        current_expenses = sum_amount(conn, "debit", start=current_start, end=current_end)
        previous_revenue = sum_amount(conn, "credit", start=previous_start, end=previous_end)
        previous_expenses = sum_amount(conn, "debit", start=previous_start, end=previous_end)
        total_vehicle_investment = get_total_vehicle_investment(conn)

    current_profit = current_revenue - current_expenses
    current_profit_percentage = (current_profit / current_revenue * 100) if current_revenue else 0
    previous_profit = previous_revenue - previous_expenses
    previous_profit_percentage = (previous_profit / previous_revenue * 100) if previous_revenue else 0

    current_roi = total_vehicle_investment
    previous_roi = total_vehicle_investment

    return jsonify({
        "revenue": {
            "value": current_revenue,
            "change": calculate_percentage_change(current_revenue, previous_revenue),
        },
        "expenses": {
            "value": current_expenses,
            "change": calculate_percentage_change(current_expenses, previous_expenses),
        },
        "profit": {
            "value": current_profit,
            "change": calculate_percentage_change(current_profit, previous_profit),
        },
        "profitPercentage": {
            "value": current_profit_percentage,
            "change": calculate_percentage_change(current_profit_percentage, previous_profit_percentage),
        },
        "roi": {
            "value": current_roi,
            "change": calculate_percentage_change(current_roi, previous_roi),
        },
    })


@app.post("/orpc/analyst/analytics/summaryStats")
@app.post("/api/orpc/analyst/analytics/summaryStats")
@app.post("/analyst/analytics/summaryStats")
@require_auth({"analyst"})
def orpc_analytics_summary_stats(user):
    payload = rpc_payload()
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if period not in PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)
    current_start, current_end, previous_start, previous_end = period_date_bounds(period, start_date_str, end_date_str)
    with connect() as conn:
        current_revenue = sum_amount(conn, "credit", start=current_start, end=current_end)
        current_expenses = sum_amount(conn, "debit", start=current_start, end=current_end)
        previous_revenue = sum_amount(conn, "credit", start=previous_start, end=previous_end)
        previous_expenses = sum_amount(conn, "debit", start=previous_start, end=previous_end)
        total_vehicle_investment = get_total_vehicle_investment(conn)

    current_profit = current_revenue - current_expenses
    current_profit_percentage = (current_profit / current_revenue * 100) if current_revenue else 0
    previous_profit = previous_revenue - previous_expenses
    previous_profit_percentage = (previous_profit / previous_revenue * 100) if previous_revenue else 0

    current_roi = total_vehicle_investment
    previous_roi = total_vehicle_investment

    return rpc_response({
        "revenue": {
            "value": current_revenue,
            "change": calculate_percentage_change(current_revenue, previous_revenue),
        },
        "expenses": {
            "value": current_expenses,
            "change": calculate_percentage_change(current_expenses, previous_expenses),
        },
        "profit": {
            "value": current_profit,
            "change": calculate_percentage_change(current_profit, previous_profit),
        },
        "profitPercentage": {
            "value": current_profit_percentage,
            "change": calculate_percentage_change(current_profit_percentage, previous_profit_percentage),
        },
        "roi": {
            "value": current_roi,
            "change": calculate_percentage_change(current_roi, previous_roi),
        },
    })

@app.post("/orpc/analyst/analytics/fleetStats")
@app.post("/api/orpc/analyst/analytics/fleetStats")
@app.post("/analyst/analytics/fleetStats")
@require_auth({"analyst"})
def orpc_analytics_fleet_stats(user):
    payload = rpc_payload()
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if period not in PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)
    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    with connect() as conn:
        vehicles = rows_to_dicts(conn.execute("SELECT id, name, color FROM vehicles ORDER BY name ASC").fetchall())
        conditions = []
        params: list[Any] = []
        if current_start is not None:
            conditions.append("SUBSTR(transaction_date, 1, 10) >= ?")
            params.append(current_start)
        if current_end is not None:
            conditions.append("SUBSTR(transaction_date, 1, 10) <= ?")
            params.append(current_end)
        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        credits = rows_to_dicts(conn.execute(
            f"SELECT vehicle_id, COALESCE(SUM(amount), 0) AS total FROM journal_entry_items {where_clause} {'AND' if where_clause else 'WHERE'} type = 'credit' GROUP BY vehicle_id",
            tuple(params),
        ).fetchall())
        debits = rows_to_dicts(conn.execute(
            f"SELECT vehicle_id, COALESCE(SUM(amount), 0) AS total FROM journal_entry_items {where_clause} {'AND' if where_clause else 'WHERE'} type = 'debit' GROUP BY vehicle_id",
            tuple(params),
        ).fetchall())

    credit_map = {row["vehicle_id"]: float(row["total"] or 0) for row in credits}
    debit_map = {row["vehicle_id"]: float(row["total"] or 0) for row in debits}
    vehicle_data = []
    for vehicle in vehicles:
        credit = credit_map.get(vehicle["id"], 0.0)
        debit = debit_map.get(vehicle["id"], 0.0)
        vehicle_data.append({
            "vehicleId": vehicle["id"],
            "vehicleName": vehicle["name"],
            "vehicleColor": vehicle["color"],
            "credit": credit,
            "debit": debit,
            "profit": credit - debit,
        })

    vehicle_data.sort(key=lambda row: row["profit"], reverse=True)
    return rpc_response(vehicle_data)


@app.post("/orpc/analyst/analytics/monthlyProfit")
@app.post("/api/orpc/analyst/analytics/monthlyProfit")
@require_auth({"analyst"})
def orpc_analytics_monthly_profit(user):
    payload = rpc_payload()
    vehicle_ids = payload.get("vehicleIds") or []
    if not isinstance(vehicle_ids, list):
        vehicle_ids = []
    vehicle_ids = [str(vid) for vid in vehicle_ids if vid]

    where_clauses: list[str] = []
    params: list[Any] = []
    if vehicle_ids:
        placeholders = ", ".join(["?"] * len(vehicle_ids))
        where_clauses.append(f"vehicle_id IN ({placeholders})")
        params.extend(vehicle_ids)

    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

    with connect() as conn:
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT to_char(transaction_date::timestamp, 'YYYY-MM-01T00:00:00') AS bucket,
                       COALESCE(SUM(CASE WHEN type = 'credit' THEN amount ELSE 0 END), 0) AS credit,
                       COALESCE(SUM(CASE WHEN type = 'debit' THEN amount ELSE 0 END), 0) AS debit
                FROM journal_entry_items
                {where_sql}
                GROUP BY to_char(transaction_date::timestamp, 'YYYY-MM-01T00:00:00')
                ORDER BY bucket DESC
                """,
                tuple(params),
            ).fetchall()
        )

    stats = [
        {
            "bucket": row["bucket"],
            "credit": float(row["credit"] or 0),
            "debit": float(row["debit"] or 0),
            "profit": float(row["credit"] or 0) - float(row["debit"] or 0),
        }
        for row in rows
    ]
    return rpc_response(stats)


@app.post("/orpc/analyst/analytics/expensesStats")
@app.post("/api/orpc/analyst/analytics/expensesStats")
@app.post("/analyst/analytics/expensesStats")
@require_auth({"analyst"})
def orpc_analytics_expenses_stats(user):
    payload = rpc_payload()
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if period not in PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)
    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    params: list[Any] = []
    where = ["jei.type = 'debit'"]
    if current_start is not None:
        where.append("SUBSTR(jei.transaction_date, 1, 10) >= ?")
        params.append(current_start)
    if current_end is not None:
        where.append("SUBSTR(jei.transaction_date, 1, 10) <= ?")
        params.append(current_end)

    with connect() as conn:
        rows = rows_to_dicts(conn.execute(
            f"""
            SELECT
                COALESCE(ec.id, 'uncategorized') AS id,
                COALESCE(ec.name, 'Uncategorized') AS name,
                COALESCE(ec.color, '6b7280') AS color,
                COALESCE(SUM(jei.amount), 0) AS amount
            FROM journal_entry_items jei
            LEFT JOIN expense_category ec ON ec.id = jei.expense_category_id
            WHERE {' AND '.join(where)}
            GROUP BY
                COALESCE(ec.id, 'uncategorized'),
                COALESCE(ec.name, 'Uncategorized'),
                COALESCE(ec.color, '6b7280')
            ORDER BY amount DESC
            """,
            tuple(params),
        ).fetchall())
    return rpc_response(rows)


@app.post("/orpc/analyst/analytics/vehicle/summaryStats")
@require_auth({"analyst"})
def orpc_vehicle_summary_stats(user):
    payload = rpc_payload()
    vehicle_id = payload.get("vehicleId")
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if not vehicle_id:
        return rpc_response({"message": "vehicleId is required"}, 400)
    if period not in VEHICLE_PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)

    current_start, current_end, previous_start, previous_end = period_date_bounds(period, start_date_str, end_date_str)
    with connect() as conn:
        current_revenue = sum_amount(conn, "credit", start=current_start, end=current_end, vehicle_id=vehicle_id)
        current_expenses = sum_amount(conn, "debit", start=current_start, end=current_end, vehicle_id=vehicle_id)
        previous_revenue = sum_amount(conn, "credit", start=previous_start, end=previous_end, vehicle_id=vehicle_id)
        previous_expenses = sum_amount(conn, "debit", start=previous_start, end=previous_end, vehicle_id=vehicle_id)

        v_row = conn.execute("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,)).fetchone()
        if v_row:
            v_serialized = serialize_vehicle_row(dict(v_row))
            vehicle_investment = float(v_serialized.get("investmentCharge") or 0.0)
        else:
            vehicle_investment = 0.0

        now_dt = datetime.now()
        month_prefix = now_dt.strftime("%Y-%m")
        month_label = now_dt.strftime("%B %Y")
        month_row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'credit' THEN amount ELSE 0 END), 0) AS revenue,
                COALESCE(SUM(CASE WHEN type = 'debit' THEN amount ELSE 0 END), 0) AS expenses
            FROM journal_entry_items
            WHERE vehicle_id = ? AND SUBSTR(transaction_date, 1, 7) = ?
            """,
            (vehicle_id, month_prefix),
        ).fetchone()
        current_month_profit = float(month_row["revenue"] or 0) - float(month_row["expenses"] or 0) if month_row else 0.0

        pb_where = ["vehicle_id = ?"]
        pb_params: list[Any] = [vehicle_id]
        if current_start is not None:
            pb_where.append("SUBSTR(transaction_date, 1, 10) >= ?")
            pb_params.append(current_start)
        if current_end is not None:
            pb_where.append("SUBSTR(transaction_date, 1, 10) <= ?")
            pb_params.append(current_end)

        pb_row = conn.execute(
            f"""
            SELECT COUNT(DISTINCT SUBSTR(transaction_date, 1, 7)) AS months_count
            FROM journal_entry_items
            WHERE {' AND '.join(pb_where)}
            """,
            tuple(pb_params),
        ).fetchone()
        n_months = int(pb_row["months_count"] or 0) if pb_row else 0

    current_profit = current_revenue - current_expenses
    current_profit_percentage = (current_profit / current_revenue * 100) if current_revenue else 0
    previous_profit = previous_revenue - previous_expenses
    previous_profit_percentage = (previous_profit / previous_revenue * 100) if previous_revenue else 0

    current_roi = vehicle_investment
    previous_roi = vehicle_investment

    avg_monthly_profit = (current_profit / n_months) if n_months > 0 else 0.0
    remaining_to_recover = max(vehicle_investment - current_profit, 0.0)
    recovery_progress_pct = (
        min(max((current_profit / vehicle_investment) * 100.0, 0.0), 100.0)
        if vehicle_investment > 0
        else (100.0 if current_profit > 0 else 0.0)
    )

    if vehicle_investment <= 0:
        months_to_recover = 0.0
        payback_status = "no_investment"
        estimated_breakeven_label = None
    elif remaining_to_recover <= 0:
        months_to_recover = 0.0
        payback_status = "recovered"
        estimated_breakeven_label = "Recovered"
    elif avg_monthly_profit > 0:
        months_to_recover = round(remaining_to_recover / avg_monthly_profit, 1)
        payback_status = "recovering"
        total_months_ahead = math.ceil(months_to_recover)
        target_year = now_dt.year + (now_dt.month - 1 + total_months_ahead) // 12
        target_month = (now_dt.month - 1 + total_months_ahead) % 12 + 1
        estimated_breakeven_label = datetime(target_year, target_month, 1).strftime("%b %Y")
    else:
        months_to_recover = None
        payback_status = "unprofitable"
        estimated_breakeven_label = None

    return rpc_response({
        "revenue": {
            "value": current_revenue,
            "change": calculate_percentage_change(current_revenue, previous_revenue),
        },
        "expenses": {
            "value": current_expenses,
            "change": calculate_percentage_change(current_expenses, previous_expenses),
        },
        "profit": {
            "value": current_profit,
            "change": calculate_percentage_change(current_profit, previous_profit),
        },
        "profitPercentage": {
            "value": current_profit_percentage,
            "change": calculate_percentage_change(current_profit_percentage, previous_profit_percentage),
        },
        "roi": {
            "value": current_roi,
            "change": calculate_percentage_change(current_roi, previous_roi),
        },
        "currentMonthProfit": {
            "value": current_month_profit,
            "monthLabel": month_label,
        },
        "paybackPeriod": {
            "monthsToRecover": months_to_recover,
            "totalInvestment": vehicle_investment,
            "totalProfit": current_profit,
            "monthsCount": n_months,
            "avgMonthlyProfit": round(avg_monthly_profit, 2),
            "remainingAmount": round(remaining_to_recover, 2),
            "recoveryProgressPct": round(recovery_progress_pct, 1),
            "status": payback_status,
            "estimatedBreakeven": estimated_breakeven_label,
        },
    })


@app.post("/orpc/analyst/analytics/vehicle/vehicleStats")
@require_auth({"analyst"})
def orpc_vehicle_vehicle_stats(user):
    payload = rpc_payload()
    vehicle_id = payload.get("vehicleId")
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if not vehicle_id:
        return rpc_response({"message": "vehicleId is required"}, 400)
    if period not in VEHICLE_PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)

    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    params: list[Any] = [vehicle_id]
    where = ["vehicle_id = ?"]
    if current_start is not None:
        where.append("SUBSTR(transaction_date, 1, 10) >= ?")
        params.append(current_start)
    if current_end is not None:
        where.append("SUBSTR(transaction_date, 1, 10) <= ?")
        params.append(current_end)

    with connect() as conn:
        rows = rows_to_dicts(conn.execute(
            f"""
            SELECT to_char(transaction_date::timestamp, 'YYYY-MM-01T00:00:00') AS bucket,
                   COALESCE(SUM(CASE WHEN type = 'credit' THEN amount ELSE 0 END), 0) AS credit,
                   COALESCE(SUM(CASE WHEN type = 'debit' THEN amount ELSE 0 END), 0) AS debit
            FROM journal_entry_items
            WHERE {' AND '.join(where)}
            GROUP BY to_char(transaction_date::timestamp, 'YYYY-MM-01T00:00:00')
            ORDER BY bucket
            """,
            tuple(params),
        ).fetchall())

    stats = [
        {
            "bucket": row["bucket"],
            "credit": float(row["credit"] or 0),
            "debit": float(row["debit"] or 0),
            "profit": float(row["credit"] or 0) - float(row["debit"] or 0),
        }
        for row in rows
    ]
    return rpc_response(stats)


@app.post("/orpc/analyst/analytics/vehicle/expensesStats")
@require_auth({"analyst"})
def orpc_vehicle_expenses_stats(user):
    payload = rpc_payload()
    vehicle_id = payload.get("vehicleId")
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if not vehicle_id:
        return rpc_response({"message": "vehicleId is required"}, 400)
    if period not in VEHICLE_PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)

    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    params: list[Any] = [vehicle_id]
    where = ["jei.type = 'debit'", "jei.vehicle_id = ?"]
    if current_start is not None:
        where.append("SUBSTR(jei.transaction_date, 1, 10) >= ?")
        params.append(current_start)
    if current_end is not None:
        where.append("SUBSTR(jei.transaction_date, 1, 10) <= ?")
        params.append(current_end)

    with connect() as conn:
        rows = rows_to_dicts(conn.execute(
            f"""
            SELECT
                COALESCE(ec.id, 'uncategorized') AS id,
                COALESCE(ec.name, 'Uncategorized') AS name,
                COALESCE(ec.color, '6b7280') AS color,
                COALESCE(SUM(jei.amount), 0) AS amount
            FROM journal_entry_items jei
            LEFT JOIN expense_category ec ON ec.id = jei.expense_category_id
            WHERE {' AND '.join(where)}
            GROUP BY
                COALESCE(ec.id, 'uncategorized'),
                COALESCE(ec.name, 'Uncategorized'),
                COALESCE(ec.color, '6b7280')
            ORDER BY amount DESC
            """,
            tuple(params),
        ).fetchall())
    return rpc_response(rows)


@app.post("/orpc/analyst/analytics/vehicle/roiStats")
@require_auth({"analyst"})
def orpc_vehicle_roi_stats(user):
    payload = rpc_payload()
    vehicle_id = payload.get("vehicleId")
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if not vehicle_id:
        return rpc_response({"message": "vehicleId is required"}, 400)
    if period not in VEHICLE_PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)

    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    with connect() as conn:
        revenue = sum_amount(conn, "credit", start=current_start, end=current_end, vehicle_id=vehicle_id)
        expenses = sum_amount(conn, "debit", start=current_start, end=current_end, vehicle_id=vehicle_id)

        v_row = conn.execute("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,)).fetchone()
        if v_row:
            v_serialized = serialize_vehicle_row(dict(v_row))
            total_investment = float(v_serialized.get("investmentCharge") or 0.0)
        else:
            total_investment = 0.0

    total_profit = revenue - expenses
    roi_percentage = (total_profit / total_investment * 100) if total_investment > 0 else 0.0
    profit_slice_pct = min(max(roi_percentage, 0.0), 100.0)
    remaining_slice_pct = 100.0 - profit_slice_pct

    return rpc_response({
        "totalProfit": total_profit,
        "totalInvestment": total_investment,
        "roiPercentage": roi_percentage,
        "profitPercentage": profit_slice_pct,
        "remainingPercentage": remaining_slice_pct,
    })


@app.post("/orpc/analyst/analytics/vehicle/ledger")
@app.post("/api/orpc/analyst/analytics/vehicle/ledger")
@require_auth({"analyst"})
def orpc_vehicle_ledger(user):
    payload = rpc_payload()
    vehicle_id = payload.get("vehicleId")
    if not vehicle_id:
        return rpc_response({"message": "vehicleId is required"}, 400)

    offset = max(int(payload.get("offset", 0)), 0)
    limit = min(max(int(payload.get("limit", 20)), 1), 10000)
    period = payload.get("period", "all_time")
    start_date_str = payload.get("startDate")
    end_date_str = payload.get("endDate")
    if period not in VEHICLE_PERIODS:
        return rpc_response({"message": "Invalid period"}, 400)

    entry_type = payload.get("type", "all")
    driver_id = payload.get("driverId")
    driver_search = payload.get("driverSearch")
    category_id = payload.get("categoryId")
    category_search = payload.get("categorySearch")
    search = payload.get("search")
    sort_by = payload.get("sortBy", "transactionDate")
    sort_order = str(payload.get("sortOrder", "desc")).lower()

    where_clauses: list[str] = ["i.vehicle_id = ?"]
    where_params: list[Any] = [vehicle_id]

    current_start, current_end, _, _ = period_date_bounds(period, start_date_str, end_date_str)
    if current_start is not None:
        where_clauses.append("SUBSTR(i.transaction_date, 1, 10) >= ?")
        where_params.append(current_start)
    if current_end is not None:
        where_clauses.append("SUBSTR(i.transaction_date, 1, 10) <= ?")
        where_params.append(current_end)

    if entry_type in ("credit", "debit"):
        where_clauses.append("i.type = ?")
        where_params.append(entry_type)

    if driver_id:
        where_clauses.append("j.driver_id = ?")
        where_params.append(driver_id)
    elif driver_search:
        where_clauses.append("LOWER(COALESCE(d.name, '')) LIKE ?")
        where_params.append(f"%{str(driver_search).strip().lower()}%")

    if category_id:
        where_clauses.append("i.expense_category_id = ?")
        where_params.append(category_id)
    elif category_search:
        where_clauses.append("LOWER(COALESCE(c.name, '')) LIKE ?")
        where_params.append(f"%{str(category_search).strip().lower()}%")

    if search:
        search_str = str(search).strip()
        search_term = f"%{search_str.lower()}%"
        where_clauses.append(
            "("
            "LOWER(COALESCE(c.name, '')) LIKE ? OR "
            "LOWER(COALESCE(i.product_name, '')) LIKE ? OR "
            "LOWER(COALESCE(i.depo, '')) LIKE ? OR "
            "LOWER(COALESCE(i.delivery_location, '')) LIKE ? OR "
            "LOWER(COALESCE(d.name, '')) LIKE ? OR "
            "LOWER(COALESCE(u.name, '')) LIKE ? OR "
            "CAST(COALESCE(i.voucher_id, 0) AS TEXT) LIKE ? OR "
            "CAST(i.journal_entry_id AS TEXT) LIKE ?"
            ")"
        )
        where_params.extend([
            search_term,
            search_term,
            search_term,
            search_term,
            search_term,
            search_term,
            f"%{search_str}%",
            f"%{search_str}%",
        ])

    where_sql = f"WHERE {' AND '.join(where_clauses)}"

    sort_map = {
        "voucherId": "COALESCE(i.voucher_id, 0)",
        "transactionDate": "i.transaction_date",
        "type": "i.type",
        "category": "LOWER(COALESCE(c.name, COALESCE(i.product_name, '')))",
        "revenue": "CASE WHEN i.type = 'credit' THEN i.amount ELSE 0 END",
        "expense": "CASE WHEN i.type = 'debit' THEN i.amount ELSE 0 END",
        "driver": "LOWER(COALESCE(d.name, ''))",
        "createdBy": "LOWER(COALESCE(u.name, ''))",
        "createdAt": "i.created_at",
    }
    order_column = sort_map.get(sort_by, "i.transaction_date")
    order_direction = "ASC" if sort_order == "asc" else "DESC"

    with connect() as conn:
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    i.id,
                    i.journal_entry_id,
                    i.voucher_id,
                    i.type,
                    i.amount,
                    i.transaction_date,
                    i.handler,
                    i.next_renewal_date,
                    i.expense_category_id,
                    i.product_name,
                    i.depo,
                    i.delivery_location,
                    i.created_at,
                    c.name AS category_name,
                    c.impact AS category_impact,
                    c.color AS category_color,
                    j.driver_id,
                    j.created_at AS entry_created_at,
                    d.name AS driver_name,
                    u.name AS created_by_name
                FROM journal_entry_items i
                LEFT JOIN journal_entries j ON j.id = i.journal_entry_id
                LEFT JOIN expense_category c ON c.id = i.expense_category_id
                LEFT JOIN drivers d ON d.id = j.driver_id
                LEFT JOIN users u ON u.id = j.created_by
                {where_sql}
                ORDER BY {order_column} {order_direction}, i.created_at DESC
                LIMIT ? OFFSET ?
                """,
                (*where_params, limit, offset),
            ).fetchall()
        )

        for row in rows:
            amount = float(row.get("amount") or 0)
            row["amount"] = amount
            row["revenue"] = amount if row.get("type") == "credit" else 0.0
            row["expense"] = amount if row.get("type") == "debit" else 0.0
            row["transaction_date"] = to_iso_datetime(
                row.get("transaction_date") or row.get("created_at") or row.get("entry_created_at")
            )
            row["created_at"] = to_iso_datetime(row.get("created_at") or row.get("entry_created_at"))

        totals_row = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_count,
                COALESCE(SUM(CASE WHEN i.type = 'credit' THEN i.amount ELSE 0 END), 0) AS total_revenue,
                COALESCE(SUM(CASE WHEN i.type = 'debit' THEN i.amount ELSE 0 END), 0) AS total_expense
            FROM journal_entry_items i
            LEFT JOIN journal_entries j ON j.id = i.journal_entry_id
            LEFT JOIN expense_category c ON c.id = i.expense_category_id
            LEFT JOIN drivers d ON d.id = j.driver_id
            LEFT JOIN users u ON u.id = j.created_by
            {where_sql}
            """,
            tuple(where_params),
        ).fetchone()

    total_count = int(totals_row["total_count"] or 0)
    total_revenue = float(totals_row["total_revenue"] or 0)
    total_expense = float(totals_row["total_expense"] or 0)

    return rpc_response({
        "data": rows,
        "meta": {
            "offset": offset,
            "limit": limit,
            "total": total_count,
            "totalRevenue": total_revenue,
            "totalExpense": total_expense,
            "netTotal": total_revenue - total_expense,
        },
    })
