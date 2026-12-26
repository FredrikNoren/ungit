const expect = require('expect.js');
const child_process = require('child_process');
const crypto = require('crypto');
const path = require('path');
const portfinder = require('portfinder');
const request = require('supertest');

const testuser = { username: 'testuser', password: 'testpassword' };

describe('authentication', () => {
  let server;
  let req;

  before(async () => {
    const port = await portfinder.getPortPromise({ port: 45132 });
    req = request(`http://127.0.0.1:${port}`);
    server = child_process.spawn('node', [
      path.join(__dirname, '..', 'source', 'server.js'),
      '--cliconfigonly',
      `--port=${port}`,
      '--no-bugtracking',
      '--authentication',
      `--users.${testuser.username}=${testuser.password}`,
    ]);
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (data) => {
        if (data.toString().includes('## Ungit started ##')) resolve();
      });
      server.on('exit', () => reject(new Error('Ungit server exited before it was started')));
    });
  });

  after(() => server.kill());

  it('should not accept a session cookie signed with a publicly known secret', async () => {
    const login = await req.post('/api/login').send(testuser).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];

    const loggedIn = await req.get('/api/loggedin').set('Cookie', cookie).expect(200);
    expect(loggedIn.body).to.eql({ loggedIn: true });

    const sessionId = decodeURIComponent(cookie).match(/=s:([^.]+)\./)[1];
    const signature = crypto
      .createHmac('sha256', 'ungit')
      .update(sessionId)
      .digest('base64')
      .replace(/=+$/, '');
    const forgedCookie = `connect.sid=${encodeURIComponent(`s:${sessionId}.${signature}`)}`;

    const forged = await req.get('/api/loggedin').set('Cookie', forgedCookie).expect(200);
    expect(forged.body).to.eql({ loggedIn: false });
  });
});
