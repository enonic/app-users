import { GraphQLInt, GraphQLString, list, nonNull, type GraphQLFields } from '/lib/graphql';
import type { PrincipalType } from '/lib/xp/auth';

import { adminHolderKeys } from '../auth/administrator';
import { deletePrincipals, getPrincipalsByKeys, searchPrincipals } from './principal.source';
import {
  PrincipalDeletionType,
  PrincipalPageType,
  PrincipalType as PrincipalObjectType,
  PrincipalTypeEnum,
} from './principal.types';

type SearchArgs = {
  types?: PrincipalType[];
  idProvider?: string;
  search?: string;
  start?: number;
  count?: number;
};

export const principalQueryFields: GraphQLFields = {
  adminHolders: {
    type: list(nonNull(GraphQLString)),
    description:
      'The key of every principal that holds `role:system.admin`, directly or through groups, the role itself included: what a caller without that role may not change.',
    resolve: () => [...adminHolderKeys()].sort(),
  },
  principals: {
    type: PrincipalPageType,
    description:
      'One page of principals of the kinds listed, in the order the search answered. No kinds is every kind.',
    args: {
      types: list(nonNull(PrincipalTypeEnum)),
      idProvider: GraphQLString,
      search: GraphQLString,
      start: GraphQLInt,
      count: GraphQLInt,
    },
    resolve: (env: { args: SearchArgs }) =>
      searchPrincipals({ ...env.args, types: env.args.types ?? [] }),
  },
  principalsByKeys: {
    type: nonNull(list(nonNull(PrincipalObjectType))),
    description:
      'The principals the keys name, in that order. A key nothing answers to is left out rather than failing the rest; a lookup that fails does fail the field.',
    args: {
      keys: nonNull(list(nonNull(GraphQLString))),
    },
    resolve: (env: { args: { keys: string[] } }) => getPrincipalsByKeys(env.args.keys),
  },
};

export const principalMutationFields: GraphQLFields = {
  deletePrincipals: {
    type: list(nonNull(PrincipalDeletionType)),
    description:
      'Deletes every key given and answers one outcome per key, so a partial failure names which key it was.',
    args: {
      keys: nonNull(list(nonNull(GraphQLString))),
    },
    resolve: (env: { args: { keys: string[] } }) => deletePrincipals(env.args.keys),
  },
};
