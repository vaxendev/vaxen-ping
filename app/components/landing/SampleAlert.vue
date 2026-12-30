<template>
    <div class="min-w-0">
        <h3 class="font-semibold text-highlighted">
            {{ alert.title }}
        </h3>

        <p class="mt-1 text-sm break-words text-muted">
            {{ alert.request }}
        </p>

        <dl class="mt-4 flex flex-col gap-2 text-sm">
            <div
                v-for="field in alert.fields"
                :key="field.name"
                class="grid grid-cols-[6rem_1fr] gap-3"
            >
                <dt class="text-muted">
                    {{ field.name }}
                </dt>

                <dd class="min-w-0 text-highlighted">
                    {{ field.value }}
                </dd>
            </div>
        </dl>
    </div>
</template>

<script setup lang="ts">
import type { SampleAlert } from '~/utils/landingSample'

defineProps<{
    alert: SampleAlert
}>()
</script>
