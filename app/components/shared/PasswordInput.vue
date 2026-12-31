<template>
    <UInput
        v-model="password"
        :type="visible ? 'text' : 'password'"
        spellcheck="false"
        autocapitalize="off"
    >
        <template #trailing>
            <UButton
                :aria-label="`${visible ? 'Hide' : 'Show'} ${label}`"
                :icon="visible ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                color="neutral"
                variant="ghost"
                size="sm"
                class="cursor-pointer"
                @click="visible = !visible"
            />
        </template>
    </UInput>
</template>

<script setup lang="ts">
const password = defineModel<string>({ required: true })

withDefaults(defineProps<{
    label?: string
}>(), {
    label: 'password'
})

const visible = ref(false)
</script>
