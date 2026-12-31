<template>
    <div class="flex flex-wrap items-center justify-between gap-4 border-t border-default p-4">
        <span class="text-xs text-muted">
            Showing {{ startIndex }}–{{ endIndex }}
            of {{ total }} {{ label }}
        </span>

        <div class="flex flex-wrap items-center gap-3">
            <USelect
                v-model="pageSize"
                :items="pageSizes"
                color="neutral"
                variant="outline"
                size="sm"
                aria-label="Rows per page"
                class="w-32"
            />

            <UPagination
                v-model:page="page"
                :total="total"
                :items-per-page="pageSize"
                :sibling-count="1"
                color="neutral"
                variant="ghost"
                active-color="primary"
                active-variant="solid"
                size="sm"
                class="app-pagination"
                :ui="{
                    item: 'max-sm:not-aria-[current=page]:hidden',
                    ellipsis: 'max-sm:hidden'
                }"
                :disabled="total === 0"
                show-edges
            />
        </div>
    </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
    total: number
    label?: string
}>(), {
    label: 'results'
})

const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const pageSizes = (props.label === 'checks' ? [25, 50, 100, 200] : [10, 25, 50, 100]).map(value => ({
    label: `${value} per page`,
    value
}))

const totalPages = computed(() =>
    Math.max(1, Math.ceil(props.total / pageSize.value))
)

const startIndex = computed(() =>
    props.total ? (page.value - 1) * pageSize.value + 1 : 0
)

const endIndex = computed(() =>
    Math.min(page.value * pageSize.value, props.total)
)

watch(pageSize, () => {
    page.value = 1
})

watch(totalPages, value => {
    page.value = Math.min(page.value, value)
})
</script>

<style scoped>
.app-pagination :deep(button:not(:disabled)) {
    cursor: pointer;
}

.app-pagination :deep(button:disabled) {
    cursor: not-allowed;
}
</style>