import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, CalendarIcon, TruckIcon } from "lucide-react";
import { Suspense, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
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

interface VehicleDetail {
	id: string;
	name: string;
	licensePlate: string;
	model?: string | null;
	year?: number | null;
}

interface VehicleMonthlyStatsItem {
	bucket: string;
	credit: number;
	debit: number;
	profit: number;
}

export const Route = createFileRoute(
	"/dashboard/analyst/analytics/$vehicleId/monthly-profit",
)({
	loader: ({ context: { orpc, queryClient }, params: { vehicleId } }) => {
		queryClient.prefetchQuery(
			orpc.accountant.vehicles.get.queryOptions({ input: { id: vehicleId } }),
		);
		queryClient.prefetchQuery(
			orpc.analyst.analytics.vehicle.vehicleStats.queryOptions({
				input: { vehicleId, period: "all_time" },
			}),
		);
	},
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

function MonthlyProfitSkeleton() {
	return (
		<div className="flex flex-1 flex-col gap-4 p-4 pt-0">
			<div className="flex items-center gap-4">
				<Skeleton className="h-9 w-9 rounded-md" />
				<div className="space-y-2">
					<Skeleton className="h-7 w-40" />
					<Skeleton className="h-4 w-28" />
				</div>
			</div>
			<Skeleton className="h-64 w-full rounded-xl" />
		</div>
	);
}

function MonthlyProfitContent({ vehicleId }: { vehicleId: string }) {
	const navigate = useNavigate();

	const { data: vehicle } = useSuspenseQuery<VehicleDetail>({
		...orpc.accountant.vehicles.get.queryOptions({ input: { id: vehicleId } }),
	});

	const { data: monthlyStats } = useSuspenseQuery<VehicleMonthlyStatsItem[]>({
		...orpc.analyst.analytics.vehicle.vehicleStats.queryOptions({
			input: { vehicleId, period: "all_time" },
		}),
	});

	const sortedMonths = useMemo(() => {
		return [...(monthlyStats ?? [])].sort((a, b) =>
			b.bucket.localeCompare(a.bucket),
		);
	}, [monthlyStats]);

	const totals = useMemo(() => {
		return sortedMonths.reduce(
			(acc, item) => {
				acc.credit += item.credit || 0;
				acc.debit += item.debit || 0;
				acc.profit += item.profit || 0;
				return acc;
			},
			{ credit: 0, debit: 0, profit: 0 },
		);
	}, [sortedMonths]);

	return (
		<div className="flex flex-1 flex-col gap-4 p-4 pt-0">
			{/* Vehicle Info Header */}
			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex items-center gap-4">
					<Button
						variant="outline"
						size="icon"
						type="button"
						onClick={() =>
							navigate({
								to: "/dashboard/analyst/analytics/$vehicleId",
								params: { vehicleId },
							})
						}
					>
						<ArrowLeftIcon className="h-4 w-4" />
					</Button>
					<div>
						<div className="flex items-center gap-2">
							<TruckIcon className="h-5 w-5 text-muted-foreground" />
							<h1 className="text-2xl font-bold tracking-tight">
								{vehicle.name}
							</h1>
						</div>
						<p className="text-sm text-muted-foreground">
							{vehicle.licensePlate}
							{vehicle.model ? ` • ${vehicle.model}` : ""}
							{vehicle.year ? ` (${vehicle.year})` : ""}
						</p>
					</div>
				</div>
			</div>

			{/* Monthly Profit Breakdown */}
			<Card className="shadow-xs">
				<CardHeader>
					<CardTitle className="flex items-center gap-2 text-lg font-semibold">
						<CalendarIcon className="h-5 w-5 text-muted-foreground" />
						Monthly Profit Breakdown
					</CardTitle>
					<CardDescription>
						Month-by-month profit, revenue, and expenses for {vehicle.name}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{sortedMonths.length === 0 ? (
						<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
							No monthly profit data recorded for this vehicle yet.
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
									{sortedMonths.map((item) => (
										<TableRow key={item.bucket}>
											<TableCell className="font-medium">
												{formatMonthYear(item.bucket)}
											</TableCell>
											<TableCell className="text-right text-emerald-600 font-medium tabular-nums">
												{formatINR(item.credit)}
											</TableCell>
											<TableCell className="text-right text-rose-600 font-medium tabular-nums">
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
											Total ({sortedMonths.length}{" "}
											{sortedMonths.length === 1 ? "month" : "months"})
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
	);
}

function RouteComponent() {
	const { vehicleId } = Route.useParams();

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
			<div className="@container/main flex flex-1 flex-col gap-2">
				<Suspense fallback={<MonthlyProfitSkeleton />}>
					<MonthlyProfitContent vehicleId={vehicleId} />
				</Suspense>
			</div>
		</>
	);
}
