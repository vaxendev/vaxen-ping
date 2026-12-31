export interface SqlDb {
    $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>
    $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>
}
