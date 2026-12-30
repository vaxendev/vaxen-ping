export const useChartColors = () => {
    const colorMode = useColorMode()

    // A canvas cannot use the CSS variables of the theme
    return computed(() => colorMode.value === 'dark'
        ? { text: '#a1a1aa', grid: '#27272a' }
        : { text: '#71717a', grid: '#e4e4e7' }
    )
}
