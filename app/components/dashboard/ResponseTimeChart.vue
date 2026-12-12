<template>
    <div class="h-[clamp(160px,26dvh,256px)] w-full mt-3"> 
        <div
            v-if="props.history.length < 2"
            class="flex h-full flex-col items-center justify-center gap-3"
        >
            <UIcon
                name="i-lucide-loader-circle"
                class="size-7 animate-spin text-primary"
            />

            <p class="text-sm font-medium">
                Collecting response time data...
            </p>

            <span class="text-xs text-muted">
                The chart will appear once enough data is available.
            </span>
        </div>

        <ClientOnly v-else>
            <Line
                :data="chartData"
                :options="chartOptions"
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
    history: {
        timestamp: number
        responseTime: number
    }[]
}>()

const chartData = computed(() => ({
    labels: props.history.map(item =>
        new Date(item.timestamp).toLocaleTimeString('en-GB')
    ),
    datasets: [
        {
            label: 'Response Time (ms)',
            data: props.history.map(item => item.responseTime),
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            borderWidth: 2,
            tension: 0.3,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHitRadius: 10
        }
    ]
}))

const chartOptions = {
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
                color: '#a1a1aa',
                maxTicksLimit: 7,
                maxRotation: 0,
                minRotation: 0,
                autoSkip: true
            },
            border: {
                display: false
            }
        },
        y: {
            beginAtZero: true,
            grid: {
                color: '#27272a'
            },
            ticks: {
                color: '#a1a1aa',
                maxTicksLimit: 6
            },
            border: {
                display: false
            }
        }
    }
}
</script>