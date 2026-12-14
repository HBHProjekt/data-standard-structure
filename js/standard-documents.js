(function (global) {
    'use strict';
    const cache = new WeakMap();
    function read(input) {
        const text = input?.dataset?.json;
        if (!text) throw new Error('Nejdřív načtěte standard.');
        const entry = cache.get(input);
        if (entry && entry.text === text) return entry.doc;
        const doc = JSON.parse(text); cache.set(input, { text, doc }); return doc;
    }
    function write(input, doc) {
        const text = JSON.stringify(doc); input.dataset.json = text; cache.set(input, { text, doc });
    }
    function shareIdenticalGroups(output) {
        const { data } = output;
        if (!Array.isArray(data.GroupsOfProperties) || !Array.isArray(data.DataObjects)) return;

        // Groups with independent editing history must retain their identities.
        const editorLinks = output.hbhEditor?.addedGroupProperties;
        const editableGroups = new Set(Array.isArray(editorLinks) ? editorLinks.map(link => link?.groupGuid) : []);
        const occurrences = new Map();
        for (const group of data.GroupsOfProperties) {
            if (group?.guid) occurrences.set(group.guid, (occurrences.get(group.guid) || 0) + 1);
        }
        const firstByDefinition = new Map();
        const aliases = new Map();
        const sharedGroups = data.GroupsOfProperties.filter(group => {
            if (!group?.guid || occurrences.get(group.guid) !== 1 || editableGroups.has(group.guid) || !Array.isArray(group.properties)) return true;
            const { guid, ...definition } = group;
            const signature = JSON.stringify(definition);
            if (firstByDefinition.has(signature)) {
                aliases.set(guid, firstByDefinition.get(signature));
                return false;
            }
            firstByDefinition.set(signature, guid);
            return true;
        });
        if (!aliases.size) return;
        data.GroupsOfProperties = sharedGroups;
        data.DataObjects = data.DataObjects.map(object => {
            const nongraphical = object?.loin?.nongraphical;
            const references = nongraphical?.groupsOfProperties;
            if (!Array.isArray(references) || !references.some(guid => aliases.has(guid))) return object;
            return { ...object, loin: { ...object.loin, nongraphical: {
                ...nongraphical, groupsOfProperties: references.map(guid => aliases.get(guid) || guid)
            } } };
        });
    }
    function serializeForDownload(doc, { includeIds = false } = {}) {
        if (!doc || typeof doc !== 'object' || Array.isArray(doc) || !doc.data || typeof doc.data !== 'object' || Array.isArray(doc.data)) {
            throw new Error('Soubor neobsahuje objekt datového standardu.');
        }
        const output = { ...doc, fileType: 'DatovyStandard' };
        if (!includeIds) {
            output.data = { ...doc.data };
            for (const table of ['DataObjects', 'Properties']) {
                if (!Array.isArray(doc.data[table])) continue;
                output.data[table] = doc.data[table].map(row => {
                    if (!row || (!Object.hasOwn(row, 'ids') && !Object.hasOwn(row, 'idsMappings'))) return row;
                    const { ids, idsMappings, ...record } = row;
                    const hasAspect = typeof record.typeAspectCode === 'string' && record.typeAspectCode.trim();
                    if (table === 'DataObjects' && !hasAspect) {
                        const codes = global.DSS_MATCHING?.aspectCodes(row) || [];
                        if (codes.length === 1) record.typeAspectCode = codes[0];
                    }
                    return record;
                });
            }
            shareIdenticalGroups(output);
        }
        return JSON.stringify(output, null, 2);
    }
    global.DSS_DOCUMENTS = { read, write, serializeForDownload, clear: input => cache.delete(input) };
})(window);
