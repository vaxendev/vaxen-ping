<template>
    <UCard class="shrink-0">
        <div class="flex flex-wrap items-center justify-between gap-x-3">
            <CardHeader
                title="Response Time History"
                description="Response time measurements over time."
                icon="i-lucide-activity"
            />

            <USelect
                v-model="selectedPeriod"
                :items="periods"
                aria-label="Response time range"
                class="w-40"
            />
        </div>

        <div class="h-64 mt-4">
            <LoadError
                v-if="!series && error"
                text="Could not load the chart."
                :loading="status === 'pending'"
                class="h-full justify-center"
                @retry="refresh()"
            />

            <USkeleton v-else-if="!series" class="h-full" aria-busy="true" />

            <p
                v-else-if="points.length < 2"
                class="flex h-full items-center justify-center text-sm text-muted"
            >
                Not enough data yet
            </p>

            <ClientOnly v-else>
                <Line
                    :data="chartData"
                    :options="chartOptions"
                    :aria-label="getResponseTimeSummary(points.map(item => item.responseTime))"
                />
            </ClientOnly>
        </div>

        <USeparator class="my-4" />

        <div class="grid grid-cols-3 text-center">
            <div v-for="stat in stats" :key="stat.label">
                <p class="text-sm text-muted">
                    {{ stat.label }}
                </p>

                <p class="mt-1 text-xl font-semibold">
                    {{ stat.value }}
                </p>
            </div>
        </div>
    </UCard>
</template>

<script setup lang="ts">
import { Line } from 'vue-chartjs'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler } from 'chart.js'
import type { ChartOptions } from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler)

const props = defineProps<{
    endpointId: string
}>()

const selectedPeriod = ref('24h')

const periods = [
    { label: 'Last hour', value: '1h' },
    { label: 'Last 6 hours', value: '6h' },
    { label: 'Last 24 hours', value: '24h' },
    { label: 'Last 7 days', value: '7d' }
]

const periodMinutes: Record<string, number> = {
    '1h': 60,
    '6h': 360,
    '24h': 1440,
    '7d': 10080
}

const range = computed(() => periodMinutes[selectedPeriod.value] ?? 1440)

const { data: series, status, error, refresh } = useLogSeries(range, props.endpointId)

const points = computed(() => series.value?.points ?? [])

const stats = computed(() => {
    const { min, avg, max } = series.value ?? {}

    return [
        { label: 'Minimum', value: min != null ? `${min} ms` : '—' },
        { label: 'Average', value: avg != null ? `${avg} ms` : '—' },
        { label: 'Maximum', value: max != null ? `${max} ms` : '—' }
    ]
})

usePolling(refresh, 5000)

const chartData = computed(() => ({
    labels: points.value.map(item =>
        new Date(item.timestamp).toLocaleTimeString('en-GB')
    ),
    datasets: [{
        label: 'Response Time',
        data: points.value.map(item => item.responseTime),
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34, 197, 94, 0.08)',
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 5,
        tension: 0.4,
        fill: true
    }]
}))

const colors = useChartColors()

const chartOptions = computed<ChartOptions<'line'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
        legend: {
            display: false
        }
    },
    scales: {
        x: {
            grid: {
                display: false
            },
            ticks: {
                color: colors.value.text,
                maxTicksLimit: 8
            }
        },
        y: {
            beginAtZero: true,
            grid: {
                color: colors.value.grid
            },
            ticks: {
                color: colors.value.text,
                callback: value => `${value} ms`
            }
        }
    }
}))
</script>