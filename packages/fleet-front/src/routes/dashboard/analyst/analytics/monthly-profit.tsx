import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
	ArrowLeftIcon,
	CalendarIcon,
	CheckIcon,
	ChevronDownIcon,
	RotateCcwIcon,
	SearchIcon,
	TruckIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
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

interface VehicleOption {
	id: string;
	name: string;
	licensePlate?: string | null;
}

interface MonthlyProfitItem {
	bucket: string;
	credit: number;
	debit: number;
	profit: number;
}

export const Route = createFileRoute(
	"/dashboard/analyst/analytics/monthly-profit",
)({
	component: RouteComponent,
});

function formatMonthYear(isoBucket: string): string {
	const date = new Date(isoBucket);
	if (Number.isNaN(date.getTime())) return isoBucket;
	return date.toLocaleDateString("en-US", {
		month: "long",
		year: "numeric",
	});
}

function RouteComponent() {
	const navigate = useNavigate();
	const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const [vehicleSearch, setVehicleSearch] = useState("");
	const dropdownRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		function handleClickOutside(event: MouseEvent) {
			if (
				dropdownRef.current &&
				!dropdownRef.current.contains(event.target as Node)
			) {
				setIsDropdownOpen(false);
			}
		}
		document.addEventListener("mousedown", handleClickOutside);
		return () => document.removeEventListener("mousedown", handleClickOutside);
	}, []);

	const { data: vehiclesData } = useQuery({
		...orpc.accountant.vehicles.list.queryOptions({
			input: { limit: 500, offset: 0 },
		}),
		staleTime: 60_000,
	});

	const vehicles: VehicleOption[] = useMemo(() => {
		return (
			(vehiclesData as { data?: VehicleOption[] } | undefined)?.data ?? []
		);
	}, [vehiclesData]);

	const filteredVehicles = useMemo(() => {
		const term = vehicleSearch.trim().toLowerCase();
		if (!term) return vehicles;
		return vehicles.filter(
			(v) =>
				v.name.toLowerCase().includes(term) ||
				(v.licensePlate && v.licensePlate.toLowerCase().includes(term)),
		);
	}, [vehicles, vehicleSearch]);

	const selectedVehicles = useMemo(() => {
		const idSet = new Set(selectedVehicleIds);
		return vehicles.filter((v) => idSet.has(v.id));
	}, [vehicles, selectedVehicleIds]);

	const {
		data: monthlyStats,
		isLoading,
		isError,
		error,
	} = useQuery<MonthlyProfitItem[]>({
		...orpc.analyst.analytics.monthlyProfit.queryOptions({
			input: { vehicleIds: selectedVehicleIds },
		}),
		placeholderData: (prev) => prev,
	});

	const rows = monthlyStats ?? [];

	const totals = useMemo(() => {
		return rows.reduce(
			(acc, item) => {
				acc.credit += item.credit || 0;
				acc.debit += item.debit || 0;
				acc.profit += item.profit || 0;
				return acc;
			},
			{ credit: 0, debit: 0, profit: 0 },
		);
	}, [rows]);

	const toggleVehicle = (vehicleId: string) => {
		setSelectedVehicleIds((prev) =>
			prev.includes(vehicleId)
				? prev.filter((id) => id !== vehicleId)
				: [...prev, vehicleId],
		);
	};

	return (
		<>
			<header className="flex h-16 shrink-0 items-center justify-between gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
				<div className="flex items-center gap-2 px-4">
					<SidebarTrigger className="-ml-1" />
					<Separator
						orientation="vertical"
						className="mr-2 data-[orientation=vertical]:h-4 self-center!"
					/>
					<span className="text-sm font-medium text-muted-foreground">
						Monthly Profit
					</span>
				</div>
			</header>

			<div className="@container/main flex flex-1 flex-col gap-4 p-4 pt-0">
				{/* Page Header */}
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div className="flex items-center gap-4">
						<Button
							variant="outline"
							size="icon"
							type="button"
							onClick={() => navigate({ to: "/dashboard/analyst/analytics" })}
						>
							<ArrowLeftIcon className="h-4 w-4" />
						</Button>
						<div>
							<h1 className="text-2xl font-bold tracking-tight">
								Monthly Profit
							</h1>
							<p className="text-sm text-muted-foreground">
								{selectedVehicles.length === 0
									? "All vehicles • Month-by-month profit breakdown"
									: `${selectedVehicles.length} ${
											selectedVehicles.length === 1 ? "vehicle" : "vehicles"
										} selected`}
							</p>
						</div>
					</div>
				</div>

				{/* Multi-Vehicle Filter + Breakdown Card */}
				<Card className="shadow-xs overflow-visible">
					<CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<CardTitle className="flex items-center gap-2 text-lg font-semibold">
								<CalendarIcon className="h-5 w-5 text-muted-foreground" />
								Monthly Profit Breakdown
							</CardTitle>
							<CardDescription>
								Filter by one or multiple vehicles to compare monthly profit
							</CardDescription>
						</div>

						{/* Multi-Vehicle Selector */}
						<div className="flex flex-wrap items-center gap-2">
							<div className="relative" ref={dropdownRef}>
								<Button
									type="button"
									variant="outline"
									onClick={() => setIsDropdownOpen((prev) => !prev)}
									className="h-9 min-w-[220px] justify-between gap-2"
								>
									<span className="flex items-center gap-2 truncate">
										<TruckIcon className="h-4 w-4 text-muted-foreground shrink-0" />
										{selectedVehicles.length === 0
											? "All Vehicles"
											: `${selectedVehicles.length} vehicle${
													selectedVehicles.length > 1 ? "s" : ""
												} selected`}
									</span>
									<ChevronDownIcon className="h-4 w-4 text-muted-foreground shrink-0" />
								</Button>

								{isDropdownOpen && (
									<div className="absolute right-0 z-50 mt-1.5 w-72 rounded-lg border bg-popover p-2 shadow-lg">
										<div className="relative mb-2">
											<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
											<Input
												placeholder="Search vehicles..."
												value={vehicleSearch}
												onChange={(e) => setVehicleSearch(e.target.value)}
												className="h-8 pl-8 text-xs"
											/>
										</div>
										<div className="max-h-60 overflow-y-auto space-y-1">
											{filteredVehicles.length === 0 ? (
												<div className="py-4 text-center text-xs text-muted-foreground">
													No vehicles found.
												</div>
											) : (
												filteredVehicles.map((vehicle) => {
													const isSelected = selectedVehicleIds.includes(
														vehicle.id,
													);
													return (
														<button
															key={vehicle.id}
															type="button"
															onClick={() => toggleVehicle(vehicle.id)}
															className={cn(
																"flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-muted",
																isSelected && "bg-primary/10 font-medium",
															)}
														>
															<div className="min-w-0 pr-2">
																<div className="truncate text-foreground">
																	{vehicle.name}
																</div>
																{vehicle.licensePlate && (
																	<div className="truncate text-xs text-muted-foreground">
																		{vehicle.licensePlate}
																	</div>
																)}
															</div>
															<div
																className={cn(
																	"flex h-4 w-4 shrink-0 items-center justify-center rounded border",
																	isSelected
																		? "border-primary bg-primary text-primary-foreground"
																		: "border-muted-foreground/40",
																)}
															>
																{isSelected && <CheckIcon className="h-3 w-3" />}
															</div>
														</button>
													);
												})
											)}
										</div>
										{selectedVehicleIds.length > 0 && (
											<div className="mt-2 border-t pt-2">
												<Button
													type="button"
													variant="ghost"
													size="sm"
													onClick={() => setSelectedVehicleIds([])}
													className="h-7 w-full text-xs"
												>
													Clear selection (All Vehicles)
												</Button>
											</div>
										)}
									</div>
								)}
							</div>

							{selectedVehicleIds.length > 0 && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => setSelectedVehicleIds([])}
									className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground"
								>
									<RotateCcwIcon className="mr-1 h-3.5 w-3.5" />
									Reset
								</Button>
							)}
						</div>
					</CardHeader>

					<CardContent className="space-y-4">
						{/* Selected Vehicle Chips */}
						{selectedVehicles.length > 0 && (
							<div className="flex flex-wrap items-center gap-1.5">
								{selectedVehicles.map((vehicle) => (
									<Badge
										key={vehicle.id}
										variant="secondary"
										className="gap-1.5 py-1 pl-2.5 pr-1.5"
									>
										<span>{vehicle.name}</span>
										<button
											type="button"
											onClick={() => toggleVehicle(vehicle.id)}
											aria-label={`Remove ${vehicle.name}`}
											className="rounded-full p-0.5 hover:bg-muted-foreground/20"
										>
											<XIcon className="h-3 w-3" />
										</button>
									</Badge>
								))}
							</div>
						)}

						{isLoading && rows.length === 0 ? (
							<Skeleton className="h-64 w-full rounded-lg" />
						) : isError ? (
							<div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
								{(error as Error)?.message ||
									"Failed to load monthly profit data. Please refresh in a moment."}
							</div>
						) : rows.length === 0 ? (
							<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
								No monthly profit data found for the selected vehicles.
							</div>
						) : (
							<div className="overflow-hidden rounded-lg border">
								<Table>
									<TableHeader className="bg-muted/50">
										<TableRow>
											<TableHead>Month</TableHead>
											<TableHead className="text-right">Revenue</TableHead>
											<TableHead className="text-right">Expenses</TableHead>
											<TableHead className="text-right">Profit</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{rows.map((item) => (
											<TableRow key={item.bucket}>
												<TableCell className="font-medium">
													{formatMonthYear(item.bucket)}
												</TableCell>
												<TableCell className="text-right font-medium text-emerald-600 tabular-nums">
													{formatINR(item.credit)}
												</TableCell>
												<TableCell className="text-right font-medium text-rose-600 tabular-nums">
													{formatINR(item.debit)}
												</TableCell>
												<TableCell
													className={cn(
														"text-right font-semibold tabular-nums",
														item.profit >= 0
															? "text-foreground"
															: "text-destructive",
													)}
												>
													{formatINR(item.profit)}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
									<TableFooter>
										<TableRow className="bg-muted/60 font-semibold">
											<TableCell>
												Total ({rows.length}{" "}
												{rows.length === 1 ? "month" : "months"})
											</TableCell>
											<TableCell className="text-right text-emerald-700 tabular-nums">
												{formatINR(totals.credit)}
											</TableCell>
											<TableCell className="text-right text-rose-700 tabular-nums">
												{formatINR(totals.debit)}
											</TableCell>
											<TableCell
												className={cn(
													"text-right font-bold tabular-nums",
													totals.profit >= 0
														? "text-emerald-700"
														: "text-destructive",
												)}
											>
												{formatINR(totals.profit)}
											</TableCell>
										</TableRow>
									</TableFooter>
								</Table>
							</div>
						)}
					</CardContent>
				</Card>
			</div>
		</>
	);
}
