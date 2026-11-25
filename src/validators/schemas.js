
const { z } = require('zod');

const status = z.enum(['todo', 'in-progress', 'done']);
const priority = z.enum(['low', 'medium', 'high']);

exports.registerSchema = z.object({
  name: z.string().trim().min(2).max(50),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
}).strict();

exports.loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
}).strict();

const taskFields = {
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000),
  status,
  priority,
  dueDate: z.coerce.date(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10),
};

exports.createTaskSchema = z.object({
  title: taskFields.title,
  description: taskFields.description.optional(),
  status: status.optional(),
  priority: priority.optional(),
  dueDate: taskFields.dueDate.optional(),
  tags: taskFields.tags.optional(),
}).strict();

exports.updateTaskSchema = z.object(taskFields).partial().strict()
  .refine((o) => Object.keys(o).length > 0, {
    message: 'Provide at least one field to update',
  });

  