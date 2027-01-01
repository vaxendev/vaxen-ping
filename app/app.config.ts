export default defineAppConfig({
    ui: {
        colors: {
            primary: 'red',
            neutral: 'zinc'
        },
        input: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-2!'
            },
            defaultVariants: {
                color: 'neutral'
            }
        },
        select: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-2!'
            },
            defaultVariants: {
                color: 'neutral'
            }
        },
        switch: {
            slots: {
                thumb: 'dark:data-[state=unchecked]:bg-white'
            },
            defaultVariants: {
                color: 'neutral'
            }
        },
        textarea: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-2!'
            },
            defaultVariants: {
                color: 'neutral'
            }
        }
    }
})