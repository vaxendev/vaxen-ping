<template>
    <div class="h-[clamp(160px,26dvh,256px)] w-full mt-3">
        <LoadError
            v-if="!history && failed"
            text="Could not load the chart."
            :loading="loading"
            class="h-full justify-center"
            @retry="emit('retry')"
        />

        <USkeleton v-else-if="!history" class="h-full" aria-busy="true" />

        <p
            v-else-if="history.length < 2"
            class="flex h-full items-center justify-center text-sm text-muted"
        >
            Not enough data yet
        </p>

        <ClientOnly v-else>
            <Line
                :data="chartData"
                :options="chartOptions"
                :aria-label="getResponseTimeSummary(history.map(item => item.responseTime))"
            />
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import { Line } from 'vue-chartjs'

import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Tooltip,
    Legend,
    Filler
} from 'chart.js'

ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Tooltip,
    Legend,
    Filler
)

const props = defineProps<{
    history?: {
        timestamp: number
        responseTime: number
    }[]
    failed?: boolean
    loading?: boolean
}>()

const emit = defineEmits<{
    retry: []
}>()

const colors = useChartColors()

const points = computed(() => props.history ?? [])

const chartData = computed(() => ({
    labels: points.value.map(item =>
        new Date(item.timestamp).toLocaleTimeString('en-GB')
    ),
    datasets: [
        {
            label: 'Response Time (ms)',
            data: points.value.map(item => item.responseTime),
            borderColor: '#22c55e',
            backgroundColor: 'rgba(34, 197, 94, 0.08)',
            borderWidth: 2,
            tension: 0.3,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHitRadius: 10
        }
    ]
}))

const chartOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
        mode: 'index' as const,
        intersect: false
    },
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
                maxTicksLimit: 7,
                maxRotation: 0,
                minRotation: 0,
                autoSkip: true,
                autoSkipPadding: 12
            },
            border: {
                display: false
            }
        },
        y: {
            beginAtZero: true,
            grid: {
                color: colors.value.grid
            },
            ticks: {
                color: colors.value.text,
                maxTicksLimit: 6,
                callback: (value: number | string) => `${value} ms`
            },
            border: {
                display: false
            }
        }
    }
}))
</script>