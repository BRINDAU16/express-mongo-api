
import { useState } from "react";
import { CheckCircle2, Circle, Plus, Trash2, ListTodo } from "lucide-react";
import "./App.css";

function App() {
  const [tasks, setTasks] = useState([
    { id: 1, title: "Welcome to your Task Manager!", completed: false },
    { id: 2, title: "Create your first task", completed: false },
  ]);

  const [newTask, setNewTask] = useState("");

  const addTask = (e) => {
    e.preventDefault();

    if (!newTask.trim()) return;

    setTasks([
      ...tasks,
      { id: Date.now(), title: newTask.trim(), completed: false },
    ]);

    setNewTask("");
  };

  const toggleTask = (id) => {
    setTasks(
      tasks.map((task) =>
        task.id === id ? { ...task, completed: !task.completed } : task
      )
    );
  };

  const deleteTask = (id) => {
    setTasks(tasks.filter((task) => task.id !== id));
  };

  const completedCount = tasks.filter((task) => task.completed).length;

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <ListTodo size={30} />
          <h1>TaskFlow</h1>
        </div>
        <span className="tagline">Your day, organized.</span>
      </header>

      <main className="container">
        <section className="welcome">
          <p className="eyebrow">YOUR PERSONAL WORKSPACE</p>
          <h2>Let's get things done.</h2>
          <p>One task at a time. You've got this!</p>
        </section>

        <section className="stats">
          <div>
            <span>Total tasks</span>
            <strong>{tasks.length}</strong>
          </div>
          <div>
            <span>Completed</span>
            <strong>{completedCount}</strong>
          </div>
          <div>
            <span>Remaining</span>
            <strong>{tasks.length - completedCount}</strong>
          </div>
        </section>

        <section className="task-card">
          <h3>My Tasks</h3>

          <form className="task-form" onSubmit={addTask}>
            <input
              type="text"
              placeholder="What needs to be done?"
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
            />
            <button type="submit">
              <Plus size={18} /> Add task
            </button>
          </form>

          <div className="task-list">
            {tasks.length === 0 ? (
              <p className="empty">No tasks yet. Add your first task!</p>
            ) : (
              tasks.map((task) => (
                <div className="task-item" key={task.id}>
                  <button
                    className="check-button"
                    onClick={() => toggleTask(task.id)}
                    aria-label="Toggle task completion"
                  >
                    {task.completed ? (
                      <CheckCircle2 color="#16a34a" />
                    ) : (
                      <Circle />
                    )}
                  </button>

                  <span className={task.completed ? "completed" : ""}>
                    {task.title}
                  </span>

                  <button
                    className="delete-button"
                    onClick={() => deleteTask(task.id)}
                    aria-label="Delete task"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
