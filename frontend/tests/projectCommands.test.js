import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectCommand, resolveProject } from '../src/projectCommands.js';
import { splitCommand } from '../src/agent.js';

const rows = [{ id: '1', name: 'name my exterior' }, { id: '2', name: 'Boston brick rowhouse' },
  { id: '3', name: 'California bungalow' }];

test('project commands resolve spoken names, conservative typos and partial phrases', () => {
  for (const [utterance, id] of [['Open name my exterior', '1'], ['Open BOSTON brick rowhouse', '2'],
    ['Load my Boston project', '2'], ['Take me to California bungalow', '3'], ['Open California bungalo', '3']]) {
    const command = projectCommand(utterance);
    assert.equal(command.type, 'open');
    assert.equal(resolveProject(rows, command.query)[0]?.id, id);
  }
  assert.deepEqual(resolveProject(rows, 'Missing exterior'), []);
  assert.equal(projectCommand('Create a project called Modern House').query, 'Modern House');
  assert.equal(projectCommand('Rename this project to Premium Renovation').query, 'Premium Renovation');
  assert.equal(projectCommand('Open the material catalogue'), null);
});

test('ambiguous choices are returned without choosing and ordinals use displayed IDs', () => {
  assert.equal(resolveProject([...rows, { id: '4', name: 'Boston modern house' }], 'my Boston project').length, 2);
  assert.equal(resolveProject(rows, 'the second project', { listed: ['3', '1', '2'] })[0].id, '1');
  assert.deepEqual(resolveProject(rows, 'the second project'), []);
  assert.equal(resolveProject(rows, 'my most recently updated project')[0].id, '1');
  assert.equal(resolveProject(rows, 'previous project', { previous: ['1', '3'], current: '1' })[0].id, '3');
});

test('a compound renovation request identifies the project before the edit clauses', () => {
  const [open, ...rest] = splitCommand('Open my Boston project, paint the main walls ivory, apply stone cladding to the pillars, change the railings to black metal, generate the preview and calculate the renovation cost.');
  assert.equal(projectCommand(open).query, 'my Boston project');
  assert.equal(rest.length, 5);
});
