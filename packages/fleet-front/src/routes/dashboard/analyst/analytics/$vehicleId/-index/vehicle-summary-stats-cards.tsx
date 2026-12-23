import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArrowRightIcon,
	ClockIcon,
	TrendingDownIcon,
	TrendingUpIcon,
} from "lucide-react";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import {
	Card,
	CardAction,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/utils";
import { orpc } from "@/orpc";

type Period =
	| "all_time"
	| "last_30d"
	| "last_3m"
	| "last_6m"
	| "last_9m"
	| "last_12m"
	| "custom";

interface VehicleSummaryStatsCardsProps {
	vehicleId: string;
	period: Period;
	startDate?: string;
	endDate?: string;
}

interface VehicleSummaryStatValue {
	value: number;
	change: number | null;
}

interface PaybackPeriodData {
	monthsToRecover: number | null;
	totalInvestment: number;
	totalProfit: number;
	monthsCount: number;
	avgMonthlyProfit: number;
	remainingAmount: number;
	recoveryProgressPct: number;
	status: "recovered" | "recovering" | "unprofitable" | "no_investment";
	estimatedBreakeven: string | null;
}

interface VehicleSummaryStatsData {
	revenue: VehicleSummaryStatValue;
	expenses: VehicleSummaryStatValue;
	profit: VehicleSummaryStatValue;
	roi: VehicleSummaryStatValue;
	currentMonthProfit?: {
		value: number;
		monthLabel: string;
	};
	paybackPeriod?: PaybackPeriodData;
}

function getPeriodDescription(period: Period): string {
	switch (period) {
		case "all_time":
			return "Compared to all-time performance";
		case "last_30d":
			return "Compared to previous 30 days";
		case "last_3m":
			return "Compared to previous 3 months";
		case "last_6m":
			return "Compared to previous 6 months";
		case "last_9m":
			return "Compared to previous 9 months";
		case "last_12m":
			return "Compared to previous 12 months";
		case "custom":
			return "Compared to previous period";
	}
}

function formatChange(change: number | null): string {
	if (change === null) return "N/A";
	const sign = change >= 0 ? "+" : "";
	return `${sign}${change.toFixed(1)}%`;
}

const skeletonCards = ["revenue", "expenses", "profit", "roi"];

function VehicleSummaryStatsCardsSkeleton() {
	return (
		<div className="*:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card dark:*:data-[slot=card]:bg-card grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
			{skeletonCards.map((card) => (
				<Card key={card} className="@container/card">
					<CardHeader>
						<Skeleton className="h-4 w-24" />
						<Skeleton className="h-8 w-32 mt-2" />
						<CardAction>
							<Skeleton className="h-5 w-16" />
						</CardAction>
					</CardHeader>
					<CardFooter className="flex-col items-start gap-1.5 text-sm">
						<Skeleton className="h-4 w-40" />
					</CardFooter>
				</Card>
			))}
		</div>
	);
}

function VehicleSummaryStatsCardsContent({
	vehicleId,
	period,
	startDate,
	endDate,
}: VehicleSummaryStatsCardsProps) {
	const { data } = useSuspenseQuery<VehicleSummaryStatsData>({
		...orpc.analyst.analytics.vehicle.summaryStats.queryOptions({
			input: { vehicleId, period, startDate, endDate },
		}),
	});

	const periodDescription = getPeriodDescription(period);

	return (
		<>
		<div className="*:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card dark:*:data-[slot=card]:bg-card grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
			<Card className="@container/card">
				<CardHeader>
					<CardDescription className="flex items-center justify-between">
						Total Revenue
						<Badge variant="outline">
							{data.revenue.change !== null && data.revenue.change >= 0 ? (
								<TrendingUpIcon />
							) : (
								<TrendingDownIcon className="text-destructive" />
							)}
							{formatChange(data.revenue.change)}
						</Badge>
					</CardDescription>
					<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
						{formatINR(data.revenue.value)}
					</CardTitle>
				</CardHeader>
				<CardFooter className="flex-col items-start gap-1.5 text-sm">
					<div className="text-muted-foreground">{periodDescription}</div>
				</CardFooter>
			</Card>
			<Card className="@container/card">
				<CardHeader>
					<CardDescription className="flex items-center justify-between">
						Expenses
						<Badge variant="outline">
							{data.expenses.change !== null && data.expenses.change <= 0 ? (
								<TrendingDownIcon className="text-destructive" />
							) : (
								<TrendingUpIcon />
							)}
							{formatChange(data.expenses.change)}
						</Badge>
					</CardDescription>
					<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
						{formatINR(data.expenses.value)}
					</CardTitle>
				</CardHeader>
				<CardFooter className="flex-col items-start gap-1.5 text-sm">
					<div className="text-muted-foreground">{periodDescription}</div>
				</CardFooter>
			</Card>
			<Card className="@container/card">
				<CardHeader>
					<CardDescription className="flex items-center justify-between">
						Profit
						<Badge variant="outline">
							{data.profit.change !== null && data.profit.change >= 0 ? (
								<TrendingUpIcon />
							) : (
								<TrendingDownIcon className="text-destructive" />
							)}
							{formatChange(data.profit.change)}
						</Badge>
					</CardDescription>
					<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
						{formatINR(data.profit.value)}
					</CardTitle>
				</CardHeader>
				<CardFooter className="flex-col items-start gap-1.5 text-sm">
					<div className="text-muted-foreground">{periodDescription}</div>
				</CardFooter>
			</Card>
			<Card className="@container/card">
				<CardHeader>
					<CardDescription className="flex items-center justify-between">
						CapEx
					</CardDescription>
					<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
						{formatINR(data.roi.value)}
					</CardTitle>
				</CardHeader>
				<CardFooter className="flex-col items-start gap-1.5 text-sm">
					<div className="text-xs text-muted-foreground opacity-80">
						total vehicle investment
					</div>
				</CardFooter>
			</Card>
		</div>
		<div className="*:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card dark:*:data-[slot=card]:bg-card mt-4 grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:shadow-xs @xl/main:grid-cols-3">
			<Card className="@container/card">
				<CardHeader>
					<CardDescription className="flex items-center justify-between">
						Net Value
					</CardDescription>
					<CardTitle
						className={`text-2xl font-semibold tabular-nums @[250px]/card:text-3xl ${
							data.profit.value - data.roi.value < 0 ? "text-destructive" : ""
						}`}
					>
						{formatINR(data.profit.value - data.roi.value)}
					</CardTitle>
				</CardHeader>
				<CardFooter className="flex-col items-start gap-1.5 text-sm">
					<div className="text-xs text-muted-foreground opacity-80">
						total profit − CapEx
					</div>
				</CardFooter>
			</Card>

			<Link
				to="/dashboard/analyst/analytics/$vehicleId/monthly-profit"
				params={{ vehicleId }}
				className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
			>
				<Card className="@container/card h-full cursor-pointer transition-all hover:border-primary/40 hover:shadow-md">
					<CardHeader>
						<CardDescription className="flex items-center justify-between">
							Monthly Profit
							<Badge variant="outline" className="gap-1">
								All months
								<ArrowRightIcon className="h-3 w-3" />
							</Badge>
						</CardDescription>
						<CardTitle
							className={`text-2xl font-semibold tabular-nums @[250px]/card:text-3xl ${
								(data.currentMonthProfit?.value ?? 0) < 0
									? "text-destructive"
									: ""
							}`}
						>
							{formatINR(data.currentMonthProfit?.value ?? 0)}
						</CardTitle>
					</CardHeader>
					<CardFooter className="flex-col items-start gap-1.5 text-sm">
						<div className="text-xs text-muted-foreground opacity-80">
							{data.currentMonthProfit?.monthLabel ||
								new Date().toLocaleDateString("en-US", {
									month: "long",
									year: "numeric",
								})}{" "}
							• Click to view all months
						</div>
					</CardFooter>
				</Card>
			</Link>

			{(() => {
				const pb = data.paybackPeriod;
				const status = pb?.status ?? "unprofitable";
				const isRecovered = status === "recovered";
				const isRecovering = status === "recovering";
				const monthsText =
					status === "no_investment"
						? "0 Months"
						: isRecovered
							? "0 Months"
							: pb?.monthsToRecover !== null && pb?.monthsToRecover !== undefined
								? `${pb.monthsToRecover} ${pb.monthsToRecover === 1 ? "Month" : "Months"}`
								: "N/A";
				const progressPct = pb?.recoveryProgressPct ?? 0;

				return (
					<Link
						to="/dashboard/analyst/analytics/$vehicleId/payback-period"
						params={{ vehicleId }}
						className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<Card
							className={`@container/card h-full cursor-pointer border-2 shadow-sm transition-all hover:shadow-md ${
								isRecovered
									? "border-emerald-400/70 bg-linear-to-br from-emerald-50/90 via-white to-teal-50/60 hover:border-emerald-500"
									: "border-amber-400/80 bg-linear-to-br from-amber-50/90 via-white to-orange-50/70 hover:border-amber-500"
							}`}
						>
							<CardHeader className="pb-2">
								<CardDescription className="flex items-center justify-between gap-2 font-semibold text-foreground/80">
									<span className="flex items-center gap-1.5">
										<ClockIcon
											className={`h-4 w-4 ${
												isRecovered ? "text-emerald-600" : "text-amber-600"
											}`}
										/>
										Payback Period (in months)
									</span>
									<Badge
										variant="outline"
										className={
											isRecovered
												? "border-emerald-300 bg-emerald-100/80 text-emerald-800"
												: isRecovering
													? "border-amber-300 bg-amber-100/80 text-amber-800"
													: "border-rose-300 bg-rose-100/80 text-rose-800"
										}
									>
										{isRecovered
											? "Recovered"
											: isRecovering && pb?.estimatedBreakeven
												? `Est. ${pb.estimatedBreakeven}`
												: status === "no_investment"
													? "No CapEx"
													: "Needs Profit"}
									</Badge>
								</CardDescription>
								<CardTitle
									className={`text-2xl font-bold tabular-nums @[250px]/card:text-3xl ${
										isRecovered
											? "text-emerald-700"
											: isRecovering
												? "text-amber-700"
												: "text-destructive"
									}`}
								>
									{monthsText}
								</CardTitle>
							</CardHeader>
							<CardFooter className="flex-col items-stretch gap-2 pt-1 text-xs">
								{/* Recovery Progress Bar */}
								<div className="space-y-1">
									<div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
										<span>Capital Recovered</span>
										<span className="font-semibold text-foreground tabular-nums">
											{progressPct}%
										</span>
									</div>
									<div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
										<div
											className={`h-full rounded-full transition-all duration-300 ${
												isRecovered ? "bg-emerald-500" : "bg-amber-500"
											}`}
											style={{ width: `${progressPct}%` }}
										/>
									</div>
								</div>

								{/* Detailed Breakdown */}
								<div className="grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-black/10 pt-1.5 text-[11px] text-muted-foreground">
									<span>
										Avg/mo ({pb?.monthsCount ?? 0}m):{" "}
										<strong className="text-foreground tabular-nums">
											{formatINR(pb?.avgMonthlyProfit ?? 0)}
										</strong>
									</span>
									<span className="text-right">
										Remaining:{" "}
										<strong className="text-foreground tabular-nums">
											{formatINR(pb?.remainingAmount ?? 0)}
										</strong>
									</span>
								</div>
								<div className="flex items-center justify-end gap-1 text-[11px] font-medium text-amber-800/80">
									<span>Click for monthly breakdown & graph</span>
									<ArrowRightIcon className="h-3 w-3" />
								</div>
							</CardFooter>
						</Card>
					</Link>
				);
			})()}
		</div>
		</>
	);
}

export function VehicleSummaryStatsCards({
	vehicleId,
	period,
	startDate,
	endDate,
}: VehicleSummaryStatsCardsProps) {
	return (
		<Suspense fallback={<VehicleSummaryStatsCardsSkeleton />}>
			<VehicleSummaryStatsCardsContent
				vehicleId={vehicleId}
				period={period}
				startDate={startDate}
				endDate={endDate}
			/>
		</Suspense>
	);
}
