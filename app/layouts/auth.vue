<template>
    <div class="h-dvh overflow-y-auto font-brand">
        <div class="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-6">
            <BrandLink />

            <div class="w-full max-w-md">
                <slot />
            </div>
        </div>
    </div>
</template>
