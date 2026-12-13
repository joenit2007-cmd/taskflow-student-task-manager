
const taskForm = document.getElementById("taskForm");
const taskInput = document.getElementById("taskInput");
const taskDate = document.getElementById("taskDate");
const taskPriority = document.getElementById("taskPriority");
const taskList = document.getElementById("taskList");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");

let tasks = [];
let currentFilter = "all";
let searchQuery = "";
let currentSort = "newest";

const priorityOrder = {
    High: 3,
    Medium: 2,
    Low: 1
};

// Load tasks from the database
async function loadTasks() {
    try {
        const response = await fetch("/api/tasks");

        if (!response.ok) {
            throw new Error("Could not load tasks");
        }

        tasks = await response.json();
        displayTasks();

    } catch (error) {
        console.error(error);
        alert("Unable to load tasks. Please try again.");
    }
}

// Update dashboard statistics
function updateStatistics() {
    const total = tasks.length;
    const completed = tasks.filter(task => task.completed).length;
    const pending = total - completed;

    document.getElementById("totalTasks").textContent = total;
    document.getElementById("completedTasks").textContent = completed;
    document.getElementById("pendingTasks").textContent = pending;
}

// Safely display text
function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

// Sort tasks
function sortTasks(taskArray) {
    const sorted = [...taskArray];

    switch (currentSort) {
        case "newest":
            sorted.sort((a, b) => b.id - a.id);
            break;

        case "oldest":
            sorted.sort((a, b) => a.id - b.id);
            break;

        case "priority-high":
            sorted.sort((a, b) =>
                priorityOrder[b.priority] - priorityOrder[a.priority]
            );
            break;

        case "priority-low":
            sorted.sort((a, b) =>
                priorityOrder[a.priority] - priorityOrder[b.priority]
            );
            break;

        case "deadline-early":
            sorted.sort((a, b) => a.date.localeCompare(b.date));
            break;

        case "deadline-late":
            sorted.sort((a, b) => b.date.localeCompare(a.date));
            break;
    }

    return sorted;
}

// Get deadline status
function getDeadlineStatus(task) {
    if (task.completed) {
        return {
            text: "Completed",
            className: "completed-status"
        };
    }

    // Compare calendar dates using local time
    const today = new Date();
    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    if (task.date < todayString) {
        return {
            text: "Overdue",
            className: "overdue-status"
        };
    }

    if (task.date === todayString) {
        return {
            text: "Due Today",
            className: "today-status"
        };
    }

    return {
        text: "Upcoming",
        className: "upcoming-status"
    };
}

// Display tasks
function displayTasks() {
    taskList.innerHTML = "";

    let filteredTasks = [...tasks];

    if (currentFilter === "pending") {
        filteredTasks = filteredTasks.filter(task => !task.completed);
    } else if (currentFilter === "completed") {
        filteredTasks = filteredTasks.filter(task => task.completed);
    }

    // Search by task name
    if (searchQuery.trim() !== "") {
        filteredTasks = filteredTasks.filter(task =>
            task.name.toLowerCase().includes(searchQuery.toLowerCase())
        );
    }

    // Apply sorting
    filteredTasks = sortTasks(filteredTasks);

    if (filteredTasks.length === 0) {
        taskList.innerHTML =
            '<p class="empty-message">No matching tasks found!</p>';

        updateStatistics();
        return;
    }

    filteredTasks.forEach(task => {
        const taskCard = document.createElement("div");
        taskCard.className = "task-card";

        if (task.completed) {
            taskCard.classList.add("completed");
        }

        const deadline = getDeadlineStatus(task);

        taskCard.innerHTML = `
            <div class="task-info">
                <h3>${escapeHTML(task.name)}</h3>

                <p>Deadline: ${escapeHTML(task.date)}</p>

                <span class="priority ${escapeHTML(task.priority.toLowerCase())}">
                    ${escapeHTML(task.priority)} Priority
                </span>

                <span class="deadline-status ${deadline.className}">
                    ${deadline.text}
                </span>
            </div>

            <div class="task-actions">
                <button class="complete-btn">
                    ${task.completed ? "Undo" : "Complete"}
                </button>

                <button class="delete-btn">Delete</button>
            </div>
        `;

        taskCard.querySelector(".complete-btn").addEventListener(
            "click",
            () => toggleTask(task.id, !task.completed)
        );

        taskCard.querySelector(".delete-btn").addEventListener(
            "click",
            () => deleteTask(task.id)
        );

        taskList.appendChild(taskCard);
    });

    updateStatistics();
}

// Sidebar active link
function setActiveLink(activeLink) {
    document.querySelectorAll(".sidebar nav a").forEach(link => {
        link.classList.remove("active");
    });

    activeLink.classList.add("active");
}

// Dashboard navigation
document.getElementById("allTasksLink").addEventListener("click", function(event) {
    event.preventDefault();
    currentFilter = "all";
    setActiveLink(this);
    displayTasks();
});

// Pending tasks
document.getElementById("myTasksLink").addEventListener("click", function(event) {
    event.preventDefault();
    currentFilter = "pending";
    setActiveLink(this);
    displayTasks();
});

// Completed tasks
document.getElementById("completedTasksLink").addEventListener("click", function(event) {
    event.preventDefault();
    currentFilter = "completed";
    setActiveLink(this);
    displayTasks();
});

// Search
searchInput.addEventListener("input", function() {
    searchQuery = this.value.trim();
    displayTasks();
});

// Sorting dropdown
sortSelect.addEventListener("change", function() {
    currentSort = this.value;
    displayTasks();
});

// Add task
taskForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const name = taskInput.value.trim();
    const date = taskDate.value;
    const priority = taskPriority.value;

    if (!name || !date) {
        alert("Please enter a task and deadline.");
        return;
    }

    try {
        const response = await fetch("/api/tasks", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: name,
                date: date,
                priority: priority
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Unable to add task");
        }

        taskForm.reset();
        taskPriority.value = "Medium";

        await loadTasks();

    } catch (error) {
        alert(error.message);
    }
});

// Complete or undo task
async function toggleTask(id, completed) {
    try {
        const response = await fetch(`/api/tasks/${id}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ completed })
        });

        if (!response.ok) {
            throw new Error("Unable to update task");
        }

        await loadTasks();

    } catch (error) {
        alert(error.message);
    }
}

// Delete task
async function deleteTask(id) {
    if (!confirm("Are you sure you want to delete this task?")) {
        return;
    }

    try {
        const response = await fetch(`/api/tasks/${id}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error("Unable to delete task");
        }

        await loadTasks();

    } catch (error) {
        alert(error.message);
    }
}

// Load tasks when page opens
loadTasks();
