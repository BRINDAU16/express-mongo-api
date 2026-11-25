
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
process.env.JWT_EXPIRES_IN = '1h';

const os = require('os');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri(), {
  runtimeAdapters: { os }
});}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(async () => {
  for (const key in mongoose.connection.collections) {
    await mongoose.connection.collections[key].deleteMany({});
  }
});

const user = {
  name: 'Asha',
  email: 'asha@example.com',
  password: 'password123'
};

async function registerAndGetToken(u = user) {
  const res = await request(app).post('/api/auth/register').send(u);
  return res.body.token;
}

describe('Auth', () => {
  test('registers a user and hides password', async () => {
    const res = await request(app).post('/api/auth/register').send(user);
    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.password).toBeUndefined();
  });

  test('rejects duplicate email', async () => {
    await request(app).post('/api/auth/register').send(user);
    const res = await request(app).post('/api/auth/register').send(user);
    expect(res.status).toBe(409);
  });

  test('rejects wrong password', async () => {
    await request(app).post('/api/auth/register').send(user);
    const res = await request(app).post('/api/auth/login').send({
      email: user.email,
      password: 'wrongpass'
    });
    expect(res.status).toBe(401);
  });
});

describe('Tasks', () => {
  test('requires authentication', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(401);
  });

  test('creates and lists tasks', async () => {
    const token = await registerAndGetToken();

    const create = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Write tests' });

    expect(create.status).toBe(201);
    expect(create.body.task.status).toBe('todo');

    const list = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${token}`);

    expect(list.body.count).toBe(1);
  });

  test("user cannot access another user's task", async () => {
    const tokenA = await registerAndGetToken();

    const tokenB = await registerAndGetToken({
      name: 'Ravi',
      email: 'ravi@example.com',
      password: 'password123'
    });

    const created = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Private' });

    const res = await request(app)
      .get(`/api/tasks/${created.body.task._id}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(404);
  });

  test('validates input', async () => {
    const token = await registerAndGetToken();

    const res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(400);
  });
});
