<template>
    <div />
</template>

<script setup lang="ts">
definePageMeta({
    layout: false
})

const { initialized, isAuthenticated, fetchSession } = useAuth()

if (!initialized.value) {
    await fetchSession()
}

await navigateTo(
    isAuthenticated.value ? '/dashboard' : '/login',
    { replace: true }
)
</script>