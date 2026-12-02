using System.Collections.Concurrent;

namespace ScoreHistory.Api.Services;

public sealed class ForgotPasswordLimiter
{
    private readonly ConcurrentDictionary<string, Queue<DateTime>> _hits = new();
    private readonly int _limit;
    private readonly TimeSpan _window;

    public ForgotPasswordLimiter(int limit = 5, TimeSpan? window = null)
    {
        _limit = limit;
        _window = window ?? TimeSpan.FromMinutes(15);
    }

    public bool Allow(string key, DateTime utcNow)
    {
        var queue = _hits.GetOrAdd(key, _ => new Queue<DateTime>());
        lock (queue)
        {
            while (queue.Count > 0 && utcNow - queue.Peek() > _window)
            {
                queue.Dequeue();
            }

            if (queue.Count >= _limit)
            {
                return false;
            }

            queue.Enqueue(utcNow);
            return true;
        }
    }
}
