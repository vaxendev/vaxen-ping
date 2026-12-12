<template>
    <div class="h-16 w-full">
        <ClientOnly>
            <Line
                v-if="history.length >= 2"
                :data="chartData"
                :options="chartOptions"
            />

            <div v-else class="flex flex-col items-center justify-center gap-2 h-full">
                <UIcon
                    name="i-lucide-loader-circle"
                    class="size-5 animate-spin text-primary"
                />

                <span class="text-xs font-medium text-muted">
                    Collecting data...
                </span>
            </div>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import { Line } from 'vue-chartjs'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Filler } from 'chart.js'
import type { ChartOptions } from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler)

const props = defineProps<{
    history: number[]
}>()

const chartData = computed(() => ({
    labels: props.history.map((_, index) => index.toString()),
    datasets: [{
        data: props.history,
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34, 197, 94, 0.08)',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.4,
        fill: true
    }]
}))

const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    scales: {
        x: { display: false },
        y: { display: false }
    },
    plugins: {
        legend: { display: false },
        tooltip: { enabled: false }
    }
}
</script>