import fs from 'fs/promises';
import path from 'path';
import { BufferJSON, initAuthCreds, proto } from 'baileys';

const queues = new Map();

const enqueue = (file, task) => {
    const next = (queues.get(file) || Promise.resolve()).catch(() => {}).then(task);
    queues.set(file, next);
    const clean = () => {
        if (queues.get(file) === next) queues.delete(file);
    };
    next.then(clean, clean);
    return next;
};

export const flushAuthState = () => Promise.allSettled([...queues.values()]);

const fixName = (name) => name.replace(/\//g, '__').replace(/:/g, '-');

const parseFile = async (file) => JSON.parse(await fs.readFile(file, 'utf-8'), BufferJSON.reviver);

const atomicWrite = async (file, content) => {
    const tmp = `${file}.tmp`;
    const handle = await fs.open(tmp, 'w');
    try {
        await handle.writeFile(content, 'utf-8');
        await handle.sync();
    } finally {
        await handle.close();
    }
    await fs.rename(tmp, file);
};

const isValidCreds = (creds) => Boolean(
    creds?.noiseKey?.private &&
    creds?.signedIdentityKey?.private &&
    creds?.signedPreKey?.keyPair &&
    creds?.registrationId !== undefined &&
    creds?.advSecretKey
);

export async function useSafeAuthState(folder) {
    await fs.mkdir(folder, { recursive: true });

    const filePath = (name) => path.join(folder, fixName(name));

    const writeData = (data, name, backup = false) => {
        if (data === undefined || data === null) return Promise.resolve();
        const content = JSON.stringify(data, BufferJSON.replacer);
        if (!content) return Promise.resolve();
        const file = filePath(name);
        return enqueue(file, async () => {
            await atomicWrite(file, content);
            if (backup) await atomicWrite(`${file}.bak`, content);
        });
    };

    const readData = async (name) => {
        const file = filePath(name);
        await queues.get(file)?.catch(() => {});
        try {
            return await parseFile(file);
        } catch {
            return null;
        }
    };

    const removeData = (name) => {
        const file = filePath(name);
        return enqueue(file, () => fs.rm(file, { force: true }));
    };

    const loadCreds = async () => {
        const file = filePath('creds.json');
        let found = false;
        for (const candidate of [file, `${file}.bak`]) {
            try {
                const creds = await parseFile(candidate);
                if (isValidCreds(creds)) return creds;
                found = true;
            } catch (err) {
                if (err.code !== 'ENOENT') found = true;
            }
        }
        if (found) throw new Error(`creds.json corrompido em ${folder}`);
        return initAuthCreds();
    };

    const creds = await loadCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${type}-${id}.json`);
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        if (value) data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            if (value === undefined) continue;
                            const name = `${category}-${id}.json`;
                            tasks.push(value === null ? removeData(name) : writeData(value, name));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            if (!isValidCreds(creds)) return;
            try {
                await writeData(creds, 'creds.json', true);
            } catch (err) {
                console.error(`❌ Erro ao salvar credenciais: ${err.message}`);
            }
        }
    };
}