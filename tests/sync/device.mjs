// One device: the real Actual engine in its own process, driven over IPC.
import * as actual from '@actual-app/api';

const [dataDir, server, token] = process.argv.slice(2);
console.log = () => undefined;
const { send } = await actual.init({ dataDir });
await send('set-server-url', { url: server, validate: false });
await send('subscribe-set-token', { token });

const actions = {
  async create() {
    await actual.runImport('My budget', async () => {
      const group = await actual.createCategoryGroup({ name: 'Needs' });
      await actual.createCategory({ name: 'Groceries', group_id: group });
    });
    await actual.createAccount({ name: 'Cash' }, 0);
    const result = await send('upload-budget', {});
    if (result?.error) throw new Error(JSON.stringify(result.error));
    return (await send('get-remote-files'))[0].groupId;
  },
  download: groupId => actual.downloadBudget(groupId),
  files: async () => (await send('get-remote-files'))?.length ?? null,
  async add(amount) {
    const [account] = await actual.getAccounts();
    const [{ id }] = (await actual.getCategories()).filter(c => c.name === 'Groceries');
    await actual.addTransactions(account.id, [{ date: '2026-12-24', amount, category: id }]);
  },
  assign: async amount => {
    const [{ id }] = (await actual.getCategories()).filter(c => c.name === 'Groceries');
    await actual.setBudgetAmount('2026-12', id, amount);
  },
  sync: () => actual.sync(),
  async look() {
    const [account] = await actual.getAccounts();
    const month = await actual.getBudgetMonth('2026-12');
    const { budgeted, spent, balance } = month.categoryGroups.flatMap(g => g.categories).find(c => c.name === 'Groceries');
    return { cash: await actual.getAccountBalance(account.id), budgeted, spent, balance };
  },
};
process.on('message', async ({ action, args }) => {
  try {
    process.send({ value: (await actions[action](...args)) ?? null });
  } catch (error) {
    process.send({ error: String(error?.message ?? error) });
  }
});
process.send({ value: 'ready' });
