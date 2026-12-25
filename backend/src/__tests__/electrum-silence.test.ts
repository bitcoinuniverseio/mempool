import { ElectrumSilence } from '../api/bitcoin/electrum-silence';

describe('ElectrumSilence', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  const setup = () => {
    const client = { status: 1, conn: { destroy: jest.fn() }, onClose: jest.fn(), onRecv: jest.fn(), request: jest.fn(() => new Promise<unknown>(() => undefined)) };
    const report = jest.fn(), original = { ...client };
    return { client, original, report, silence: new ElectrumSilence(client, report) };
  };

  it('does not call an idle connection silent', () => {
    const { client, silence } = setup();
    client.request(); client.onRecv();
    jest.advanceTimersByTime(3_600_000);
    expect(() => silence.assertAnswering()).not.toThrow();
    client.request(); jest.advanceTimersByTime(14_999);
    expect(() => silence.assertAnswering()).not.toThrow();
    expect(client.conn.destroy).not.toHaveBeenCalled();
  });

  it('refuses at 15 s, drops once at 60 s and reopens on the first byte only', () => {
    const { client, original, report, silence } = setup();
    client.request(); jest.advanceTimersByTime(15_000);
    expect(() => silence.assertAnswering()).toThrow(expect.objectContaining({ code: 'ETIMEDOUT' }));
    jest.advanceTimersByTime(45_000);
    expect(client.conn.destroy).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    client.onClose(); expect(original.onClose).toHaveBeenCalledTimes(1);
    // A new connection is not yet an answer, and it gets its own full minute.
    client.request(); jest.advanceTimersByTime(59_000);
    expect(() => silence.assertAnswering()).toThrow();
    expect(client.conn.destroy).toHaveBeenCalledTimes(1);
    client.onRecv(); expect(original.onRecv).toHaveBeenCalledTimes(1);
    expect(() => silence.assertAnswering()).not.toThrow();
    jest.advanceTimersByTime(120_000);
    expect(client.conn.destroy).toHaveBeenCalledTimes(1);
  });

  it('keeps a slow server that still sends something', () => {
    const { client, silence } = setup();
    for (let i = 0; i < 20; i++) { client.request(); jest.advanceTimersByTime(14_000); client.onRecv(); }
    expect(() => silence.assertAnswering()).not.toThrow();
    expect(client.conn.destroy).not.toHaveBeenCalled();
  });

  it('leaves a missing connection to its own error', () => {
    const { client, silence } = setup();
    client.request(); jest.advanceTimersByTime(20_000);
    client.status = 0;
    expect(() => silence.assertAnswering()).not.toThrow();
  });
});
