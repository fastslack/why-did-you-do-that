export function wasmEngine(db) {
    return {
        name: "Relate, WebAssembly",
        async run(cypher, params) {
            const r = JSON.parse(db.execute(cypher, Object.keys(params).length ? JSON.stringify(params) : null));
            if (r.error)
                throw new Error(r.error);
            return { rows: r.rows, ms: r.elapsed_ms, plan: r.plan };
        },
        checkpoint() { },
    };
}
