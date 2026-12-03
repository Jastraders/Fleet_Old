import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
	type ColumnDef,
	flexRender,
	getCoreRowModel,
	useReactTable,
} from "@tanstack/react-table";
import {
	ArrowDown,
	ArrowUp,
	ArrowUpDown,
	RotateCcwIcon,
	SearchIcon,
	TagIcon,
	TrendingDownIcon,
	TrendingUpIcon,
	UserIcon,
	WalletIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	FilterAutocomplete,
	type FilterOption,
} from "@/components/ui/filter-autocomplete";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn, formatINR } from "@/lib/utils";
import { orpc } from "@/orpc";
import {
	AccountantDownloadButton,
	downloadExcelCompatibleCsv,
} from "@/routes/dashboard/accountant/-shared/admin-helpers";

export interface VehicleLedgerRow {
	id: string;
	journal_entry_id: string;
	voucher_id: number | null;
	type: "credit" | "debit";
	amount: number;
	revenue: number;
	expense: number;
	transaction_date: string | null;
	handler: string | null;
	next_renewal_date: string | null;
	expense_category_id: string | null;
	product_name: string | null;
	depo: string | null;
	delivery_location: string | null;
	category_name: string | null;
	category_impact: string | null;
	category_color: string | null;
	driver_id: string | null;
	driver_name: string | null;
	created_by_name: string | null;
}

interface VehicleLedgerResponse {
	data: VehicleLedgerRow[];
	meta: {
		offset: number;
		limit: number;
		total: number;
		totalRevenue: number;
		totalExpense: number;
		netTotal: number;
	};
}

interface VehicleLedgerTableProps {
	vehicleId: string;
	period:
		| "all_time"
		| "last_30d"
		| "last_3m"
		| "last_6m"
		| "last_9m"
		| "last_12m"
		| "custom";
	startDate?: string;
	endDate?: string;
}

type SortKey =
	| "voucherId"
	| "transactionDate"
	| "type"
	| "category"
	| "revenue"
	| "expense"
	| "driver"
	| "createdBy";

const typeOptions = [
	{ value: "all", label: "All Types" },
	{ value: "credit", label: "Revenue" },
	{ value: "debit", label: "Expense" },
] as const;

const formatLedgerDate = (value: string | null) =>
	value
		? new Intl.DateTimeFormat("en-GB", {
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
			}).format(new Date(value))
		: "-";

const createSortHeader = (
	label: string,
	sortKey: SortKey,
	currentSortBy: string,
	currentSortOrder: string,
	onSort: (sortBy: SortKey, sortOrder: "asc" | "desc") => void,
) => {
	const isActive = currentSortBy === sortKey;
	const nextOrder: "asc" | "desc" =
		isActive && currentSortOrder === "desc" ? "asc" : "desc";
	const Icon =
		isActive && currentSortOrder === "asc"
			? ArrowUp
			: isActive && currentSortOrder === "desc"
				? ArrowDown
				: ArrowUpDown;

	return (
		<Button
			variant="ghost"
			size="sm"
			className="gap-1.5 px-0 hover:bg-transparent"
			onClick={() => onSort(sortKey, nextOrder)}
		>
			{label}
			<Icon
				className={cn(
					"h-3.5 w-3.5 transition-colors",
					isActive ? "text-foreground" : "text-muted-foreground",
				)}
			/>
		</Button>
	);
};

const createColumns = (
	currentSortBy: string,
	currentSortOrder: string,
	onSort: (sortBy: SortKey, sortOrder: "asc" | "desc") => void,
): ColumnDef<VehicleLedgerRow>[] => [
	{
		accessorKey: "voucher_id",
		header: () =>
			createSortHeader(
				"Voucher",
				"voucherId",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) =>
			row.original.voucher_id ? (
				<span className="font-mono text-xs font-medium">
					#{row.original.voucher_id}
				</span>
			) : (
				<span className="text-muted-foreground">-</span>
			),
	},
	{
		accessorKey: "transaction_date",
		header: () =>
			createSortHeader(
				"Date",
				"transactionDate",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) => formatLedgerDate(row.original.transaction_date),
	},
	{
		accessorKey: "type",
		header: () =>
			createSortHeader(
				"Type",
				"type",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) => {
			const isCredit = row.original.type === "credit";
			return (
				<Badge
					variant="outline"
					className={cn(
						"font-medium",
						isCredit
							? "border-emerald-200 bg-emerald-50 text-emerald-700"
							: "border-rose-200 bg-rose-50 text-rose-700",
					)}
				>
					{isCredit ? "Revenue" : "Expense"}
				</Badge>
			);
		},
	},
	{
		id: "category",
		header: () =>
			createSortHeader(
				"Category / Particulars",
				"category",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) => {
			const item = row.original;
			if (item.type === "debit") {
				return (
					<div className="flex items-center gap-2">
						{item.category_color && (
							<span
								className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
								style={{ backgroundColor: `#${item.category_color}` }}
							/>
						)}
						<span className="font-medium">
							{item.category_name || "Uncategorized"}
						</span>
					</div>
				);
			}
			const route =
				item.depo && item.delivery_location
					? `${item.depo} → ${item.delivery_location}`
					: item.depo || item.delivery_location || "";
			return (
				<div>
					<div className="font-medium">{item.product_name || "Revenue"}</div>
					{route && (
						<div className="text-xs text-muted-foreground">{route}</div>
					)}
				</div>
			);
		},
	},
	{
		accessorKey: "category_impact",
		header: "Impact",
		cell: ({ row }) =>
			row.original.type === "debit" ? (
				<span className="text-xs text-muted-foreground">
					{row.original.category_impact || "-"}
				</span>
			) : (
				<span className="text-muted-foreground">-</span>
			),
	},
	{
		accessorKey: "driver_name",
		header: () =>
			createSortHeader(
				"Driver",
				"driver",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) => row.original.driver_name || "-",
	},
	{
		accessorKey: "revenue",
		header: () =>
			createSortHeader(
				"Revenue",
				"revenue",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) =>
			row.original.revenue > 0 ? (
				<span className="font-medium text-emerald-600">
					{formatINR(row.original.revenue)}
				</span>
			) : (
				<span className="text-muted-foreground">-</span>
			),
	},
	{
		accessorKey: "expense",
		header: () =>
			createSortHeader(
				"Expense",
				"expense",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) =>
			row.original.expense > 0 ? (
				<span className="font-medium text-rose-600">
					{formatINR(row.original.expense)}
				</span>
			) : (
				<span className="text-muted-foreground">-</span>
			),
	},
	{
		accessorKey: "created_by_name",
		header: () =>
			createSortHeader(
				"Created By",
				"createdBy",
				currentSortBy,
				currentSortOrder,
				onSort,
			),
		cell: ({ row }) => row.original.created_by_name || "-",
	},
];

export function VehicleLedgerTable({
	vehicleId,
	period,
	startDate,
	endDate,
}: VehicleLedgerTableProps) {
	const router = useRouter();
	const queryClient = useQueryClient();

	const [offset, setOffset] = useState(0);
	const limit = 20;
	const [searchValue, setSearchValue] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [entryType, setEntryType] = useState<"all" | "credit" | "debit">("all");
	const [driverId, setDriverId] = useState<string | undefined>(undefined);
	const [driverSearch, setDriverSearch] = useState<string | undefined>(
		undefined,
	);
	const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
	const [categorySearch, setCategorySearch] = useState<string | undefined>(
		undefined,
	);
	const [sortBy, setSortBy] = useState<SortKey>("transactionDate");
	const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
	const [isDownloading, setIsDownloading] = useState(false);

	// Reset offset when vehicle or period changes
	useEffect(() => {
		setOffset(0);
	}, [vehicleId, period, startDate, endDate]);

	// Debounce search input
	useEffect(() => {
		const timer = setTimeout(() => {
			const trimmed = searchValue.trim();
			setDebouncedSearch(trimmed);
			setOffset(0);
		}, 300);
		return () => clearTimeout(timer);
	}, [searchValue]);

	const { data: driversData, isLoading: isLoadingDrivers } = useQuery({
		...orpc.accountant.drivers.list.queryOptions({
			input: { limit: 100, offset: 0 },
		}),
		staleTime: 60_000,
	});

	const { data: categoriesData, isLoading: isLoadingCategories } = useQuery({
		...orpc.accountant.expenseCategories.list.queryOptions({
			input: { limit: 100, offset: 0 },
		}),
		staleTime: 60_000,
	});

	const driverOptions: FilterOption[] = useMemo(() => {
		const rows = (driversData as { data?: Array<{ id: string; name: string; phoneNumber?: string | null }> } | undefined)?.data ?? [];
		return rows.map((d) => ({
			id: d.id,
			label: d.name,
			sublabel: d.phoneNumber || undefined,
		}));
	}, [driversData]);

	const categoryOptions: FilterOption[] = useMemo(() => {
		const rows = (categoriesData as { data?: Array<{ id: string; name: string; impact?: string[] }> } | undefined)?.data ?? [];
		return rows.map((c) => ({
			id: c.id,
			label: c.name,
			sublabel: c.impact?.length ? c.impact.join(", ") : undefined,
		}));
	}, [categoriesData]);

	const activeDriverLabel = useMemo(() => {
		if (driverId) {
			return driverOptions.find((o) => o.id === driverId)?.label ?? "";
		}
		return driverSearch ?? "";
	}, [driverId, driverSearch, driverOptions]);

	const activeCategoryLabel = useMemo(() => {
		if (categoryId) {
			return categoryOptions.find((o) => o.id === categoryId)?.label ?? "";
		}
		return categorySearch ?? "";
	}, [categoryId, categorySearch, categoryOptions]);

	const isDateRangeInvalid = Boolean(
		period === "custom" && startDate && endDate && startDate > endDate,
	);

	const { data: ledgerData, isLoading } = useQuery<VehicleLedgerResponse>({
		...orpc.analyst.analytics.vehicle.ledger.queryOptions({
			input: {
				vehicleId,
				offset,
				limit,
				period,
				startDate: isDateRangeInvalid ? undefined : startDate,
				endDate: isDateRangeInvalid ? undefined : endDate,
				type: entryType,
				driverId,
				driverSearch,
				categoryId,
				categorySearch,
				search: debouncedSearch || undefined,
				sortBy,
				sortOrder,
			},
		}),
		placeholderData: (prev) => prev,
	});

	const rows = ledgerData?.data ?? [];
	const meta = ledgerData?.meta ?? {
		offset: 0,
		limit,
		total: 0,
		totalRevenue: 0,
		totalExpense: 0,
		netTotal: 0,
	};

	const currentPage = Math.floor(offset / limit) + 1;
	const totalPages = Math.max(1, Math.ceil(meta.total / limit));

	const hasActiveFilters = Boolean(
		debouncedSearch ||
			entryType !== "all" ||
			driverId ||
			driverSearch ||
			categoryId ||
			categorySearch,
	);

	const handleResetAllFilters = () => {
		setSearchValue("");
		setDebouncedSearch("");
		setEntryType("all");
		setDriverId(undefined);
		setDriverSearch(undefined);
		setCategoryId(undefined);
		setCategorySearch(undefined);
		setOffset(0);
	};

	const handleSort = (newSortBy: SortKey, newSortOrder: "asc" | "desc") => {
		setSortBy(newSortBy);
		setSortOrder(newSortOrder);
		setOffset(0);
	};

	const handleDriverSelect = (
		option: FilterOption | null,
		customText?: string,
	) => {
		if (option) {
			setDriverId(option.id);
			setDriverSearch(undefined);
		} else if (customText) {
			setDriverId(undefined);
			setDriverSearch(customText);
		} else {
			setDriverId(undefined);
			setDriverSearch(undefined);
		}
		setOffset(0);
	};

	const handleCategorySelect = (
		option: FilterOption | null,
		customText?: string,
	) => {
		if (option) {
			setCategoryId(option.id);
			setCategorySearch(undefined);
		} else if (customText) {
			setCategoryId(undefined);
			setCategorySearch(customText);
		} else {
			setCategoryId(undefined);
			setCategorySearch(undefined);
		}
		setOffset(0);
	};

	const handleDownload = async () => {
		setIsDownloading(true);
		try {
			let exportRecords = rows;
			if (meta.total > rows.length) {
				const fullResult = (await queryClient.fetchQuery(
					orpc.analyst.analytics.vehicle.ledger.queryOptions({
						input: {
							vehicleId,
							offset: 0,
							limit: 10000,
							period,
							startDate: isDateRangeInvalid ? undefined : startDate,
							endDate: isDateRangeInvalid ? undefined : endDate,
							type: entryType,
							driverId,
							driverSearch,
							categoryId,
							categorySearch,
							search: debouncedSearch || undefined,
							sortBy,
							sortOrder,
						},
					}),
				)) as VehicleLedgerResponse | undefined;
				if (fullResult?.data) {
					exportRecords = fullResult.data;
				}
			}

			downloadExcelCompatibleCsv(
				`vehicle-ledger-${vehicleId}`,
				exportRecords.map((item) => ({
					Voucher: item.voucher_id ?? "",
					Date: formatLedgerDate(item.transaction_date),
					Type: item.type === "credit" ? "Revenue" : "Expense",
					Category:
						item.type === "debit"
							? item.category_name || "Uncategorized"
							: item.product_name || "Revenue",
					Route:
						item.depo || item.delivery_location
							? `${item.depo ?? ""} -> ${item.delivery_location ?? ""}`.trim()
							: "",
					Impact: item.category_impact ?? "",
					Driver: item.driver_name ?? "",
					Revenue: item.revenue > 0 ? item.revenue : 0,
					Expense: item.expense > 0 ? item.expense : 0,
					"Created By": item.created_by_name ?? "",
				})),
			);
		} finally {
			setIsDownloading(false);
		}
	};

	const columns = useMemo(
		() => createColumns(sortBy, sortOrder, handleSort),
		[sortBy, sortOrder],
	);

	const table = useReactTable({
		data: rows,
		columns,
		getCoreRowModel: getCoreRowModel(),
	});

	return (
		<Card className="col-span-full shadow-xs">
			<CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 pb-4">
				<div>
					<CardTitle className="text-lg font-semibold">
						Vehicle Ledger
					</CardTitle>
					<CardDescription>
						Complete expense, revenue, and category history for this vehicle
					</CardDescription>
				</div>
				<AccountantDownloadButton
					disabled={isDownloading || meta.total === 0}
					onDownload={handleDownload}
				/>
			</CardHeader>

			<CardContent className="flex flex-col gap-4">
				{/* Filter Bar */}
				<div className="flex flex-wrap items-center gap-2.5">
					<div className="relative flex-1 min-w-[200px]">
						<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
						<Input
							placeholder="Search voucher, category, product, driver..."
							value={searchValue}
							onChange={(e) => setSearchValue(e.currentTarget.value)}
							className="h-9 pl-8 pr-8"
						/>
						{searchValue && (
							<button
								type="button"
								onClick={() => {
									setSearchValue("");
									setDebouncedSearch("");
									setOffset(0);
								}}
								aria-label="Clear search"
								className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
							>
								<XIcon className="h-3.5 w-3.5" />
							</button>
						)}
					</div>

					<Select
						items={typeOptions}
						value={entryType}
						onValueChange={(val) => {
							if (!val) return;
							setEntryType(val as "all" | "credit" | "debit");
							setOffset(0);
						}}
					>
						<SelectTrigger className="h-9 w-[150px]">
							<SelectValue placeholder="All Types" />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{typeOptions.map((opt) => (
									<SelectItem key={opt.value} value={opt.value}>
										{opt.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>

					<FilterAutocomplete
						value={activeDriverLabel}
						selectedId={driverId}
						onSelect={handleDriverSelect}
						placeholder="Filter driver..."
						icon={<UserIcon className="h-4 w-4 text-muted-foreground" />}
						options={driverOptions}
						isLoading={isLoadingDrivers}
						className="flex-1 min-w-[180px]"
						ariaLabel="Filter by driver"
					/>

					<FilterAutocomplete
						value={activeCategoryLabel}
						selectedId={categoryId}
						onSelect={handleCategorySelect}
						placeholder="Filter category..."
						icon={<TagIcon className="h-4 w-4 text-muted-foreground" />}
						options={categoryOptions}
						isLoading={isLoadingCategories}
						className="flex-1 min-w-[180px]"
						ariaLabel="Filter by expense category"
					/>

					{hasActiveFilters && (
						<Button
							variant="ghost"
							size="sm"
							onClick={handleResetAllFilters}
							className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground"
							title="Reset all filters"
						>
							<RotateCcwIcon className="mr-1 h-3.5 w-3.5" />
							Reset
						</Button>
					)}
				</div>

				{/* Grand Total Summary Strip */}
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<div className="flex items-center gap-3 rounded-lg border bg-card p-3 shadow-2xs">
						<div className="rounded-md bg-emerald-500/10 p-2 text-emerald-600">
							<TrendingUpIcon className="h-5 w-5" />
						</div>
						<div>
							<p className="text-xs font-medium text-muted-foreground">
								Grand Total Revenue
							</p>
							<p className="text-lg font-bold text-emerald-600">
								{formatINR(meta.totalRevenue)}
							</p>
						</div>
					</div>

					<div className="flex items-center gap-3 rounded-lg border bg-card p-3 shadow-2xs">
						<div className="rounded-md bg-rose-500/10 p-2 text-rose-600">
							<TrendingDownIcon className="h-5 w-5" />
						</div>
						<div>
							<p className="text-xs font-medium text-muted-foreground">
								Grand Total Expense
							</p>
							<p className="text-lg font-bold text-rose-600">
								{formatINR(meta.totalExpense)}
							</p>
						</div>
					</div>

					<div className="flex items-center gap-3 rounded-lg border bg-card p-3 shadow-2xs">
						<div className="rounded-md bg-primary/10 p-2 text-primary">
							<WalletIcon className="h-5 w-5" />
						</div>
						<div>
							<p className="text-xs font-medium text-muted-foreground">
								Grand Total (Net Profit)
							</p>
							<p
								className={cn(
									"text-lg font-bold",
									meta.netTotal >= 0 ? "text-foreground" : "text-rose-600",
								)}
							>
								{formatINR(meta.netTotal)}
							</p>
						</div>
					</div>
				</div>

				{/* Ledger Data Table */}
				<div className="overflow-hidden rounded-lg border">
					<Table>
						<TableHeader className="sticky top-0 z-10 bg-muted">
							{table.getHeaderGroups().map((headerGroup) => (
								<TableRow key={headerGroup.id}>
									{headerGroup.headers.map((header) => (
										<TableHead key={header.id}>
											{header.isPlaceholder
												? null
												: flexRender(
														header.column.columnDef.header,
														header.getContext(),
													)}
										</TableHead>
									))}
								</TableRow>
							))}
						</TableHeader>

						<TableBody>
							{isLoading && rows.length === 0 ? (
								Array.from({ length: 5 }).map((_, idx) => (
									<TableRow key={`ledger-skel-${idx}`}>
										<TableCell colSpan={columns.length}>
											<Skeleton className="h-6 w-full" />
										</TableCell>
									</TableRow>
								))
							) : table.getRowModel().rows?.length ? (
								table.getRowModel().rows.map((row) => (
									<TableRow
										key={row.id}
										className="cursor-pointer hover:bg-muted/50 transition-colors"
										onClick={() => {
											void router.navigate({
												to: "/dashboard/accountant/journal-entries/$entryId",
												params: { entryId: row.original.journal_entry_id },
											});
										}}
									>
										{row.getVisibleCells().map((cell) => (
											<TableCell key={cell.id}>
												{flexRender(
													cell.column.columnDef.cell,
													cell.getContext(),
												)}
											</TableCell>
										))}
									</TableRow>
								))
							) : (
								<TableRow>
									<TableCell
										colSpan={columns.length}
										className="h-24 text-center text-muted-foreground"
									>
										No ledger transactions found for this vehicle.
									</TableCell>
								</TableRow>
							)}
						</TableBody>

						{rows.length > 0 && (
							<TableFooter>
								<TableRow className="bg-muted/60 font-semibold">
									<TableCell colSpan={6} className="text-right">
										Grand Total ({meta.total}{" "}
										{meta.total === 1 ? "entry" : "entries"}):
									</TableCell>
									<TableCell className="text-emerald-700">
										{formatINR(meta.totalRevenue)}
									</TableCell>
									<TableCell className="text-rose-700">
										{formatINR(meta.totalExpense)}
									</TableCell>
									<TableCell>
										<span
											className={cn(
												"text-xs font-bold",
												meta.netTotal >= 0
													? "text-emerald-700"
													: "text-rose-700",
											)}
										>
											Net: {formatINR(meta.netTotal)}
										</span>
									</TableCell>
								</TableRow>
							</TableFooter>
						)}
					</Table>
				</div>

				{/* Pagination */}
				<div className="flex items-center justify-between gap-4">
					<div className="text-xs text-muted-foreground">
						Showing {meta.total === 0 ? 0 : offset + 1}–
						{Math.min(offset + limit, meta.total)} of {meta.total} transactions
					</div>
					<div className="flex items-center gap-4">
						<div className="text-sm text-muted-foreground">
							Page {currentPage} of {totalPages}
						</div>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setOffset(Math.max(0, offset - limit))}
								disabled={offset === 0}
							>
								Previous
							</Button>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setOffset(offset + limit)}
								disabled={offset + limit >= meta.total}
							>
								Next
							</Button>
						</div>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
