<template>
    <p v-if="!activeEndpoints" class="py-12 text-center text-sm text-muted">
        No active results
    </p>

    <div v-else class="mt-4 flex flex-col items-center gap-6 2xl:flex-row">
        <div class="relative h-48 w-48 shrink-0">
            <ClientOnly>
                <Doughnut
                    :data="chartData"
                    :options="chartOptions"
                    :aria-label="`${props.total} ${label.toLowerCase()}: ${props.online} online, ${props.offline} offline`"
                />
            </ClientOnly>
            <div class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span class="text-3xl font-semibold">
                    {{ props.total }}
                </span>

                <span class="text-sm text-muted">
                    {{ label }}
                </span>
            </div>
        </div>

        <div class="w-full flex-1 space-y-4">
            <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-2">
                    <span class="size-3 rounded-sm bg-green-500"></span>
                    <span class="text-sm">Online</span>
                </div>

                <div class="flex items-center gap-6">
                    <span class="font-medium">{{ props.online }}</span>
                    <span class="text-sm text-muted">
                        {{ onlinePercentage }}%
                    </span>
                </div>
            </div>

            <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-2">
                    <span class="size-3 rounded-sm bg-red-500"></span>
                    <span class="text-sm">Offline</span>
                </div>

                <div class="flex items-center gap-6">
                    <span class="font-medium">{{ props.offline }}</span>
                    <span class="text-sm text-muted">
                        {{ offlinePercentage }}%
                    </span>
                </div>
            </div>
        </div>
    </div>
</template>
<script setup lang="ts">
import { Doughnut } from 'vue-chartjs'

import {
    Chart as ChartJS,
    ArcElement,
    Tooltip,
    Legend
} from 'chart.js'

ChartJS.register(ArcElement, Tooltip, Legend)

const props = defineProps<{
    total: number
    online: number
    offline: number
}>()

const chartData = computed(() => ({
    labels: ['Online', 'Offline'],
    datasets: [
        {
            data: [props.online, props.offline],
            backgroundColor: ['#22c55e', '#ef4444'],
            borderWidth: 0
        }
    ]
}))

const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '78%',
    plugins: {
        legend: {
            display: false
        }
    }
}

const activeEndpoints = computed(() => props.online + props.offline)

const label = computed(() => props.total === 1 ? 'Endpoint' : 'Endpoints')

const onlinePercentage = computed(() => {
    if (activeEndpoints.value === 0) return 0

    return Math.round(
        (props.online / activeEndpoints.value) * 100
    )
})

const offlinePercentage = computed(() => {
    if (activeEndpoints.value === 0) return 0

    return Math.round(
        (props.offline / activeEndpoints.value) * 100
    )
})
</script>