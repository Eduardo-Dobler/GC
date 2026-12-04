import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp, validEventInput } from './test-app';

describe('autenticação local', () => {
  it('invalida o token depois que a pessoa encerra a sessão', async () => {
    const context = await createTestApp();
    const login = await request(context.app)
      .post('/api/auth/login')
      .send({ email: 'carlos@gc.local', password: 'demo123' })
      .expect(200);

    const token = login.body.data.token as string;
    expect(login.body.data.user.role.id).toBe('role-owner');
    expect(login.body.data.user.passwordHash).toBeUndefined();
    await request(context.app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    await request(context.app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`).expect(204);
    await request(context.app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('cadastra uma conta nova como membro quando há um dono e impede e-mail repetido', async () => {
    const context = await createTestApp();
    const body = { name: 'Novo Membro', email: 'novo@gc.local', password: 'senha123' };
    const created = await request(context.app).post('/api/auth/register').send(body).expect(201);
    expect(created.body.data.user.role.id).toBe('role-member');
    expect(created.body.data.user.email).toBe('novo@gc.local');
    await request(context.app).post('/api/auth/register').send(body).expect(409);
  });

  it('exige a senha para excluir os dados da conta e encerrar todas as sessões', async () => {
    const { app, dataPath } = await createTestApp();
    const account = { name: 'Conta Temporária', email: 'temporaria@gc.local', password: 'senha123' };
    const { body } = await request(app).post('/api/auth/register').send(account).expect(201);
    const { token, user } = body.data;
    const second = await request(app).post('/api/auth/login').send(account).expect(200);
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).post('/api/notes').set(auth).send({ title: 'Nota pessoal' }).expect(201);

    await request(app).delete('/api/auth/me').set(auth).send({ password: 'errada' }).expect(403);
    await request(app).get('/api/notes').set(auth).expect(200);
    await request(app).delete('/api/auth/me').set(auth).send({ password: account.password }).expect(204);

    const data = JSON.parse(await readFile(dataPath, 'utf8'));
    expect(data.users.some((item: { id: string }) => item.id === user.id)).toBe(false);
    expect(data.notes.some((item: { userId: string }) => item.userId === user.id)).toBe(false);
    await request(app).get('/api/auth/me').set(auth).expect(401);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${second.body.data.token}`).expect(401);
    await request(app).post('/api/auth/login').send(account).expect(401);
    await request(app).post('/api/auth/register').send(account).expect(201);
  });

  it('preserva eventos e transfere a comunidade ao excluir seu dono', async () => {
    const { app, store } = await createTestApp();
    const { body } = await request(app).post('/api/auth/login').send({ email: 'carlos@gc.local', password: 'demo123' }).expect(200);
    const ownerId = body.data.user.id as string;
    const other = store.snapshot().users.find(user => user.id !== ownerId)!;
    const auth = { Authorization: `Bearer ${body.data.token}` };
    await request(app).post('/api/events').set(auth).send(validEventInput()).expect(201);
    await request(app).delete('/api/auth/me').set(auth).send({ password: 'demo123' }).expect(204);

    expect(store.snapshot().users.find(user => user.id === other.id)?.roleId).toBe('role-owner');
    const login = await request(app).post('/api/auth/login').send({ email: other.email, password: 'demo123' }).expect(200);
    const events = await request(app).get('/api/events?period=all').set('Authorization', `Bearer ${login.body.data.token}`).expect(200);
    expect(events.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ createdBy: ownerId, creator: null })]));
  });

  it('protege rotas sem sessão e devolve erros de validação em português', async () => {
    const context = await createTestApp();
    const unauthorized = await request(context.app).get('/api/auth/me').expect(401);
    expect(unauthorized.body.error.code).toBe('AUTH_REQUIRED');

    const invalid = await request(context.app)
      .post('/api/auth/login')
      .send({ email: 'invalido', password: '' })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.error.fields.email).toBe('Informe um e-mail válido.');
  });

  it('trata um corpo JSON malformado como requisição inválida', async () => {
    const context = await createTestApp();
    const response = await request(context.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(response.body.error).toEqual({
      code: 'INVALID_JSON',
      message: 'O corpo da requisição contém JSON inválido.',
    });
  });

  it('mantém o e-mail único quando dois cadastros chegam juntos', async () => {
    const context = await createTestApp();
    const account = { name: 'Cadastro Concorrente', email: 'concorrente@gc.local', password: 'senha123' };
    const responses = await Promise.all([
      request(context.app).post('/api/auth/register').send(account),
      request(context.app).post('/api/auth/register').send(account),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(context.store.snapshot().users.filter((user) => user.email === account.email)).toHaveLength(1);
  });

  it('expõe a identificação de saúde da API sem exigir sessão', async () => {
    const context = await createTestApp();
    const response = await request(context.app).get('/api/health').expect(200);
    expect(response.body).toEqual({ data: { status: 'ok', mode: 'offline', schemaVersion: 1 } });
  });
});
