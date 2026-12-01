import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReviewProjects, projectPortal, resolveReviewProject } from '../lib/review-taxonomy.mjs'

test('the portal descriptor contains only authorized groups, project metadata and nodes', () => {
  const descriptor = {
    audiences:[{role:'other-team'}], pinProfiles:{admin:'another-account'},
    groups:{
      Studio:{category:'AI & assistants',ai:{section:'provider',cluster:'Design tools',creatorLabel:'Open creator'}},
      Unrelated:{category:'Security & access'},
    },
    workspaces:[{name:'Design',sourceName:'Native design',children:[
      {name:'Drafts',sourceName:'Native drafts'},{name:'Unrelated area',sourceName:'Restricted'},
    ],focusRowId:'other-row',priorityGroups:['Unrelated','Studio']}],
    projectCategories:{'Native drafts':'Design & publishing',Restricted:'Software development'},
    nodes:{'private-host':{location:'Internal location'}},
  }
  const visible = [{id:'allowed',group:'Studio',kind:'Console',href:'https://example.test',projects:['Native drafts']}]
  const portal = projectPortal(descriptor,visible,[])
  assert.deepEqual(Object.keys(portal.groups),['Studio'])
  assert.deepEqual(portal.groups.Studio.ai,{section:'provider',cluster:'Design tools'})
  assert.deepEqual(portal.nodes,{})
  assert.deepEqual(portal.projectCategories,{'Native drafts':'Design & publishing'})
  const [workspace] = portal.workspaces
  assert.equal(workspace.name,'Design')
  assert.deepEqual(workspace.children.map(child => child.name),['Drafts'])
  assert.deepEqual(workspace.priorityGroups,['Studio'])
  assert.equal(workspace.sourceName,'')
  assert.equal(workspace.focusRowId,undefined)
  assert.equal(portal.audiences,undefined)
  assert.equal(portal.pinProfiles,undefined)
  const withApp = projectPortal(descriptor,[...visible,{group:'Studio',kind:'App',href:'https://example.test/studio'}],[])
  assert.equal(withApp.groups.Studio.ai.creatorLabel,'Open creator')
})

test('native projects supply the default workspace list and keep their original edit keys', () => {
  const native = {name:'One team',rows:[],liveRows:[],docRows:[],groups:[]}
  const portal = projectPortal({},[],[])
  const [workspace] = buildReviewProjects([native],portal.workspaces)
  assert.equal(workspace.sourceName,native.name)
  assert.deepEqual(workspace.children,[])
  assert.equal(resolveReviewProject([workspace],'one team'),workspace)
  assert.deepEqual(buildReviewProjects([native],[]),[])
})
