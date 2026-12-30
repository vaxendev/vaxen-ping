<template>
    <div class="flex w-full max-w-[900px] flex-col">
        <AccountForm />
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})
</script>
