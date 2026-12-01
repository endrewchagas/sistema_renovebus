export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      anexos: {
        Row: {
          arquivo_url: string
          bucket: string
          criado_em: string
          data_captura: string | null
          entidade_id: string
          entidade_tipo: string
          enviado_por: string | null
          id: string
          legenda: string | null
          nome_arquivo: string | null
          origem: string | null
          tamanho_bytes: number | null
          tipo: Database["public"]["Enums"]["anexo_tipo"]
        }
        Insert: {
          arquivo_url: string
          bucket?: string
          criado_em?: string
          data_captura?: string | null
          entidade_id: string
          entidade_tipo: string
          enviado_por?: string | null
          id?: string
          legenda?: string | null
          nome_arquivo?: string | null
          origem?: string | null
          tamanho_bytes?: number | null
          tipo: Database["public"]["Enums"]["anexo_tipo"]
        }
        Update: {
          arquivo_url?: string
          bucket?: string
          criado_em?: string
          data_captura?: string | null
          entidade_id?: string
          entidade_tipo?: string
          enviado_por?: string | null
          id?: string
          legenda?: string | null
          nome_arquivo?: string | null
          origem?: string | null
          tamanho_bytes?: number | null
          tipo?: Database["public"]["Enums"]["anexo_tipo"]
        }
        Relationships: []
      }
      aprovacoes: {
        Row: {
          aprovador_id: string | null
          cliente_nome: string | null
          comentario_decisao: string | null
          custo_preparacao: number | null
          decidido_em: string | null
          decisao: Database["public"]["Enums"]["aprovacao_decisao"]
          desconto_percentual: number | null
          id: string
          invalidada_em: string | null
          invalidada_motivo: string | null
          justificativa: string | null
          margem_percentual: number | null
          margem_valor: number | null
          nivel: Database["public"]["Enums"]["aprovacao_nivel"]
          oportunidade_id: string | null
          orcamento_id: string | null
          preco_ata: number | null
          preco_sugerido: number | null
          solicitado_em: string
          solicitante_id: string | null
          valor_proposto: number | null
          veiculo_id: string | null
        }
        Insert: {
          aprovador_id?: string | null
          cliente_nome?: string | null
          comentario_decisao?: string | null
          custo_preparacao?: number | null
          decidido_em?: string | null
          decisao?: Database["public"]["Enums"]["aprovacao_decisao"]
          desconto_percentual?: number | null
          id?: string
          invalidada_em?: string | null
          invalidada_motivo?: string | null
          justificativa?: string | null
          margem_percentual?: number | null
          margem_valor?: number | null
          nivel: Database["public"]["Enums"]["aprovacao_nivel"]
          oportunidade_id?: string | null
          orcamento_id?: string | null
          preco_ata?: number | null
          preco_sugerido?: number | null
          solicitado_em?: string
          solicitante_id?: string | null
          valor_proposto?: number | null
          veiculo_id?: string | null
        }
        Update: {
          aprovador_id?: string | null
          cliente_nome?: string | null
          comentario_decisao?: string | null
          custo_preparacao?: number | null
          decidido_em?: string | null
          decisao?: Database["public"]["Enums"]["aprovacao_decisao"]
          desconto_percentual?: number | null
          id?: string
          invalidada_em?: string | null
          invalidada_motivo?: string | null
          justificativa?: string | null
          margem_percentual?: number | null
          margem_valor?: number | null
          nivel?: Database["public"]["Enums"]["aprovacao_nivel"]
          oportunidade_id?: string | null
          orcamento_id?: string | null
          preco_ata?: number | null
          preco_sugerido?: number | null
          solicitado_em?: string
          solicitante_id?: string | null
          valor_proposto?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aprovacoes_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aprovacoes_orcamento_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aprovacoes_solicitante_profiles_fkey"
            columns: ["solicitante_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aprovacoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aprovacoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      capitais: {
        Row: {
          cidade: string
          latitude: number | null
          longitude: number | null
          uf: string
        }
        Insert: {
          cidade: string
          latitude?: number | null
          longitude?: number | null
          uf: string
        }
        Update: {
          cidade?: string
          latitude?: number | null
          longitude?: number | null
          uf?: string
        }
        Relationships: []
      }
      chamado_contrato_info: {
        Row: {
          assinatura_compradora_em: string | null
          assinatura_vendedora_em: string | null
          chamado_id: string
          contrato_assinado_url: string | null
          enviado_assinatura_em: string | null
          forma_pagamento: string | null
          foro: string | null
          minuta_url: string | null
          observacoes: string | null
          oportunidade_id: string
          prazo_entrega: string | null
          quantidade_veiculos: number
          updated_at: string
          valor_total: number | null
        }
        Insert: {
          assinatura_compradora_em?: string | null
          assinatura_vendedora_em?: string | null
          chamado_id: string
          contrato_assinado_url?: string | null
          enviado_assinatura_em?: string | null
          forma_pagamento?: string | null
          foro?: string | null
          minuta_url?: string | null
          observacoes?: string | null
          oportunidade_id: string
          prazo_entrega?: string | null
          quantidade_veiculos?: number
          updated_at?: string
          valor_total?: number | null
        }
        Update: {
          assinatura_compradora_em?: string | null
          assinatura_vendedora_em?: string | null
          chamado_id?: string
          contrato_assinado_url?: string | null
          enviado_assinatura_em?: string | null
          forma_pagamento?: string | null
          foro?: string | null
          minuta_url?: string | null
          observacoes?: string | null
          oportunidade_id?: string
          prazo_entrega?: string | null
          quantidade_veiculos?: number
          updated_at?: string
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "chamado_contrato_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_contrato_info_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_embarcados_info: {
        Row: {
          atualizado_em: string
          chamado_id: string
          criado_em: string
          data_retirada: string | null
          justificativa_sem_equipamento: string | null
          responsavel_tecnico_id: string | null
          sem_equipamento_embarcado: boolean
        }
        Insert: {
          atualizado_em?: string
          chamado_id: string
          criado_em?: string
          data_retirada?: string | null
          justificativa_sem_equipamento?: string | null
          responsavel_tecnico_id?: string | null
          sem_equipamento_embarcado?: boolean
        }
        Update: {
          atualizado_em?: string
          chamado_id?: string
          criado_em?: string
          data_retirada?: string | null
          justificativa_sem_equipamento?: string | null
          responsavel_tecnico_id?: string | null
          sem_equipamento_embarcado?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "chamado_embarcados_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_embarcados_info_responsavel_tecnico_id_fkey"
            columns: ["responsavel_tecnico_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_entrega_info: {
        Row: {
          aceite_comprador: boolean
          aceite_em: string | null
          assinatura_url: string | null
          chamado_id: string
          data_entrega: string | null
          hora_entrega: string | null
          km_entrega: string | null
          observacoes: string | null
          recebedor_cpf: string | null
          recebedor_nome: string | null
          termo_entrega_url: string | null
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          aceite_comprador?: boolean
          aceite_em?: string | null
          assinatura_url?: string | null
          chamado_id: string
          data_entrega?: string | null
          hora_entrega?: string | null
          km_entrega?: string | null
          observacoes?: string | null
          recebedor_cpf?: string | null
          recebedor_nome?: string | null
          termo_entrega_url?: string | null
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          aceite_comprador?: boolean
          aceite_em?: string | null
          assinatura_url?: string | null
          chamado_id?: string
          data_entrega?: string | null
          hora_entrega?: string | null
          km_entrega?: string | null
          observacoes?: string | null
          recebedor_cpf?: string | null
          recebedor_nome?: string | null
          termo_entrega_url?: string | null
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_entrega_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_entrega_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_entrega_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_multas_info: {
        Row: {
          bloqueio_descricao: string | null
          bloqueio_impeditivo: boolean
          chamado_id: string
          observacoes: string | null
          updated_at: string
        }
        Insert: {
          bloqueio_descricao?: string | null
          bloqueio_impeditivo?: boolean
          chamado_id: string
          observacoes?: string | null
          updated_at?: string
        }
        Update: {
          bloqueio_descricao?: string | null
          bloqueio_impeditivo?: boolean
          chamado_id?: string
          observacoes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_multas_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_nf_info: {
        Row: {
          arquivo_nf_url: string | null
          chamado_id: string
          confirmacao_cliente: string | null
          data_emissao_nf: string | null
          data_entrega_agendada: string | null
          hora_entrega_agendada: string | null
          local_entrega: string | null
          numero_nf: string | null
          recebedor_cpf: string | null
          recebedor_nome: string | null
          serie_nf: string | null
          updated_at: string
          valor_nf: number | null
          veiculo_id: string
        }
        Insert: {
          arquivo_nf_url?: string | null
          chamado_id: string
          confirmacao_cliente?: string | null
          data_emissao_nf?: string | null
          data_entrega_agendada?: string | null
          hora_entrega_agendada?: string | null
          local_entrega?: string | null
          numero_nf?: string | null
          recebedor_cpf?: string | null
          recebedor_nome?: string | null
          serie_nf?: string | null
          updated_at?: string
          valor_nf?: number | null
          veiculo_id: string
        }
        Update: {
          arquivo_nf_url?: string | null
          chamado_id?: string
          confirmacao_cliente?: string | null
          data_emissao_nf?: string | null
          data_entrega_agendada?: string | null
          hora_entrega_agendada?: string | null
          local_entrega?: string | null
          numero_nf?: string | null
          recebedor_cpf?: string | null
          recebedor_nome?: string | null
          serie_nf?: string | null
          updated_at?: string
          valor_nf?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_nf_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_nf_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_nf_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_preparacao_info: {
        Row: {
          chamado_id: string
          data_conclusao_real: string | null
          data_inicio: string | null
          data_prevista_entrega: string | null
          observacoes: string | null
          oficina: string | null
          updated_at: string
        }
        Insert: {
          chamado_id: string
          data_conclusao_real?: string | null
          data_inicio?: string | null
          data_prevista_entrega?: string | null
          observacoes?: string | null
          oficina?: string | null
          updated_at?: string
        }
        Update: {
          chamado_id?: string
          data_conclusao_real?: string | null
          data_inicio?: string | null
          data_prevista_entrega?: string | null
          observacoes?: string | null
          oficina?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_preparacao_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_transferencia_info: {
        Row: {
          chamado_id: string
          data_entrega: string
          data_transferencia: string | null
          evidencia_url: string | null
          nps_comentario: string | null
          nps_enviado_em: string | null
          nps_nota: number | null
          observacoes: string | null
          oportunidade_id: string | null
          prazo_limite: string
          responsavel_transferencia: string | null
          situacao: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          chamado_id: string
          data_entrega: string
          data_transferencia?: string | null
          evidencia_url?: string | null
          nps_comentario?: string | null
          nps_enviado_em?: string | null
          nps_nota?: number | null
          observacoes?: string | null
          oportunidade_id?: string | null
          prazo_limite: string
          responsavel_transferencia?: string | null
          situacao?: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          chamado_id?: string
          data_entrega?: string
          data_transferencia?: string | null
          evidencia_url?: string | null
          nps_comentario?: string | null
          nps_enviado_em?: string | null
          nps_nota?: number | null
          observacoes?: string | null
          oportunidade_id?: string | null
          prazo_limite?: string
          responsavel_transferencia?: string | null
          situacao?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_transferencia_info_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: true
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_transferencia_info_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_transferencia_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_transferencia_info_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados: {
        Row: {
          aberto_em: string
          codigo: string
          concluido_em: string | null
          escopo: Database["public"]["Enums"]["chamado_escopo"]
          id: string
          observacoes: string | null
          oportunidade_id: string | null
          prazo_sla: string | null
          responsavel_id: string | null
          solicitante_id: string | null
          status: Database["public"]["Enums"]["chamado_status"]
          tipo: Database["public"]["Enums"]["chamado_tipo"]
          veiculo_id: string
        }
        Insert: {
          aberto_em?: string
          codigo?: string
          concluido_em?: string | null
          escopo?: Database["public"]["Enums"]["chamado_escopo"]
          id?: string
          observacoes?: string | null
          oportunidade_id?: string | null
          prazo_sla?: string | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: Database["public"]["Enums"]["chamado_status"]
          tipo: Database["public"]["Enums"]["chamado_tipo"]
          veiculo_id: string
        }
        Update: {
          aberto_em?: string
          codigo?: string
          concluido_em?: string | null
          escopo?: Database["public"]["Enums"]["chamado_escopo"]
          id?: string
          observacoes?: string | null
          oportunidade_id?: string | null
          prazo_sla?: string | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: Database["public"]["Enums"]["chamado_status"]
          tipo?: Database["public"]["Enums"]["chamado_tipo"]
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamados_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_responsavel_profiles_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_solicitante_profiles_fkey"
            columns: ["solicitante_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_interacoes: {
        Row: {
          autor_id: string | null
          cliente_id: string
          created_at: string
          id: string
          texto: string
          tipo: Database["public"]["Enums"]["cliente_interacao_tipo"]
        }
        Insert: {
          autor_id?: string | null
          cliente_id: string
          created_at?: string
          id?: string
          texto: string
          tipo?: Database["public"]["Enums"]["cliente_interacao_tipo"]
        }
        Update: {
          autor_id?: string | null
          cliente_id?: string
          created_at?: string
          id?: string
          texto?: string
          tipo?: Database["public"]["Enums"]["cliente_interacao_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "cliente_interacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_interesses: {
        Row: {
          cliente_id: string
          created_at: string
          custo: number | null
          id: string
          observacao: string | null
          situacao: Database["public"]["Enums"]["cliente_interesse_situacao"]
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          cliente_id: string
          created_at?: string
          custo?: number | null
          id?: string
          observacao?: string | null
          situacao?: Database["public"]["Enums"]["cliente_interesse_situacao"]
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          cliente_id?: string
          created_at?: string
          custo?: number | null
          id?: string
          observacao?: string | null
          situacao?: Database["public"]["Enums"]["cliente_interesse_situacao"]
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cliente_interesses_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_interesses_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_interesses_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          created_at: string
          criado_por: string | null
          documento: string | null
          email: string | null
          etapa: Database["public"]["Enums"]["cliente_etapa"]
          id: string
          motivo_perda: string | null
          nome: string
          observacoes: string | null
          origem: string | null
          telefone: string | null
          tipo_cliente: Database["public"]["Enums"]["tipo_cliente"]
          uf: string | null
          updated_at: string
          vendedor_id: string | null
        }
        Insert: {
          created_at?: string
          criado_por?: string | null
          documento?: string | null
          email?: string | null
          etapa?: Database["public"]["Enums"]["cliente_etapa"]
          id?: string
          motivo_perda?: string | null
          nome: string
          observacoes?: string | null
          origem?: string | null
          telefone?: string | null
          tipo_cliente?: Database["public"]["Enums"]["tipo_cliente"]
          uf?: string | null
          updated_at?: string
          vendedor_id?: string | null
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          documento?: string | null
          email?: string | null
          etapa?: Database["public"]["Enums"]["cliente_etapa"]
          id?: string
          motivo_perda?: string | null
          nome?: string
          observacoes?: string | null
          origem?: string | null
          telefone?: string | null
          tipo_cliente?: Database["public"]["Enums"]["tipo_cliente"]
          uf?: string | null
          updated_at?: string
          vendedor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      codigo_sequencia: {
        Row: {
          ano: number
          prefixo: string
          ultimo: number
        }
        Insert: {
          ano: number
          prefixo: string
          ultimo?: number
        }
        Update: {
          ano?: number
          prefixo?: string
          ultimo?: number
        }
        Relationships: []
      }
      comentarios: {
        Row: {
          autor_id: string | null
          chamado_id: string
          criado_em: string
          id: string
          texto: string
        }
        Insert: {
          autor_id?: string | null
          chamado_id: string
          criado_em?: string
          id?: string
          texto: string
        }
        Update: {
          autor_id?: string | null
          chamado_id?: string
          criado_em?: string
          id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "comentarios_autor_profiles_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comentarios_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      config_alcadas: {
        Row: {
          created_at: string
          desconto_maximo_percentual: number
          id: string
          nivel: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          desconto_maximo_percentual?: number
          id?: string
          nivel: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          desconto_maximo_percentual?: number
          id?: string
          nivel?: string
          updated_at?: string
        }
        Relationships: []
      }
      config_logistica: {
        Row: {
          consumo_km_litro: number | null
          created_at: string
          fator_rodoviario: number | null
          id: boolean
          preco_diesel_litro: number | null
          updated_at: string
        }
        Insert: {
          consumo_km_litro?: number | null
          created_at?: string
          fator_rodoviario?: number | null
          id?: boolean
          preco_diesel_litro?: number | null
          updated_at?: string
        }
        Update: {
          consumo_km_litro?: number | null
          created_at?: string
          fator_rodoviario?: number | null
          id?: boolean
          preco_diesel_litro?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      config_sla: {
        Row: {
          created_at: string
          id: string
          prazo_horas: number
          tipo_chamado: Database["public"]["Enums"]["chamado_tipo"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          prazo_horas: number
          tipo_chamado: Database["public"]["Enums"]["chamado_tipo"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          prazo_horas?: number
          tipo_chamado?: Database["public"]["Enums"]["chamado_tipo"]
          updated_at?: string
        }
        Relationships: []
      }
      contrato_docs_itens: {
        Row: {
          aplicavel_a: string
          arquivo_url: string | null
          chamado_id: string
          documento: string
          id: string
          observacao: string | null
          ordem: number
          status: Database["public"]["Enums"]["doc_item_status"]
          updated_at: string
        }
        Insert: {
          aplicavel_a?: string
          arquivo_url?: string | null
          chamado_id: string
          documento: string
          id?: string
          observacao?: string | null
          ordem?: number
          status?: Database["public"]["Enums"]["doc_item_status"]
          updated_at?: string
        }
        Update: {
          aplicavel_a?: string
          arquivo_url?: string | null
          chamado_id?: string
          documento?: string
          id?: string
          observacao?: string | null
          ordem?: number
          status?: Database["public"]["Enums"]["doc_item_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_docs_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      debitos_itens: {
        Row: {
          chamado_id: string
          comprovante_url: string | null
          created_at: string
          forma_pagamento: string | null
          id: string
          observacao: string | null
          ordem: number
          orgao: string | null
          status: Database["public"]["Enums"]["doc_item_status"]
          tipo: Database["public"]["Enums"]["debito_tipo"]
          uf: string | null
          updated_at: string
          valor: number
        }
        Insert: {
          chamado_id: string
          comprovante_url?: string | null
          created_at?: string
          forma_pagamento?: string | null
          id?: string
          observacao?: string | null
          ordem?: number
          orgao?: string | null
          status?: Database["public"]["Enums"]["doc_item_status"]
          tipo: Database["public"]["Enums"]["debito_tipo"]
          uf?: string | null
          updated_at?: string
          valor?: number
        }
        Update: {
          chamado_id?: string
          comprovante_url?: string | null
          created_at?: string
          forma_pagamento?: string | null
          id?: string
          observacao?: string | null
          ordem?: number
          orgao?: string | null
          status?: Database["public"]["Enums"]["doc_item_status"]
          tipo?: Database["public"]["Enums"]["debito_tipo"]
          uf?: string | null
          updated_at?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "debitos_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      distancias_override: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          km_rodoviario: number
          observacao: string | null
          uf_destino: string
          uf_origem: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          km_rodoviario: number
          observacao?: string | null
          uf_destino: string
          uf_origem: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          km_rodoviario?: number
          observacao?: string | null
          uf_destino?: string
          uf_origem?: string
        }
        Relationships: []
      }
      documentacao_itens: {
        Row: {
          chamado_id: string
          concluido_em: string | null
          created_at: string
          id: string
          observacao: string | null
          ordem: number
          orgao: string
          status: Database["public"]["Enums"]["doc_item_status"]
          uf: string | null
          updated_at: string
        }
        Insert: {
          chamado_id: string
          concluido_em?: string | null
          created_at?: string
          id?: string
          observacao?: string | null
          ordem?: number
          orgao: string
          status?: Database["public"]["Enums"]["doc_item_status"]
          uf?: string | null
          updated_at?: string
        }
        Update: {
          chamado_id?: string
          concluido_em?: string | null
          created_at?: string
          id?: string
          observacao?: string | null
          ordem?: number
          orgao?: string
          status?: Database["public"]["Enums"]["doc_item_status"]
          uf?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentacao_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      embarcado_item_anexos: {
        Row: {
          anexo_id: string
          created_at: string
          embarcado_item_id: string
          id: string
        }
        Insert: {
          anexo_id: string
          created_at?: string
          embarcado_item_id: string
          id?: string
        }
        Update: {
          anexo_id?: string
          created_at?: string
          embarcado_item_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "embarcado_item_anexos_anexo_id_fkey"
            columns: ["anexo_id"]
            isOneToOne: false
            referencedRelation: "anexos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "embarcado_item_anexos_embarcado_item_id_fkey"
            columns: ["embarcado_item_id"]
            isOneToOne: false
            referencedRelation: "embarcado_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      embarcado_itens: {
        Row: {
          atualizado_em: string
          chamado_id: string
          criado_em: string
          destino: Database["public"]["Enums"]["destino_embarcado"] | null
          id: string
          identificacao: string | null
          justificativa_nao_retirado: string | null
          observacao: string | null
          retirado: boolean
          tipo_equipamento_id: string | null
        }
        Insert: {
          atualizado_em?: string
          chamado_id: string
          criado_em?: string
          destino?: Database["public"]["Enums"]["destino_embarcado"] | null
          id?: string
          identificacao?: string | null
          justificativa_nao_retirado?: string | null
          observacao?: string | null
          retirado?: boolean
          tipo_equipamento_id?: string | null
        }
        Update: {
          atualizado_em?: string
          chamado_id?: string
          criado_em?: string
          destino?: Database["public"]["Enums"]["destino_embarcado"] | null
          id?: string
          identificacao?: string | null
          justificativa_nao_retirado?: string | null
          observacao?: string | null
          retirado?: boolean
          tipo_equipamento_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "embarcado_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamado_embarcados_info"
            referencedColumns: ["chamado_id"]
          },
          {
            foreignKeyName: "embarcado_itens_tipo_equipamento_id_fkey"
            columns: ["tipo_equipamento_id"]
            isOneToOne: false
            referencedRelation: "tipos_equipamento_embarcado"
            referencedColumns: ["id"]
          },
        ]
      }
      entrega_checklist_itens: {
        Row: {
          chamado_id: string
          conferido: boolean
          descricao: string
          divergencia: string | null
          foto_url: string | null
          id: string
          ordem: number
          origem: string
          updated_at: string
        }
        Insert: {
          chamado_id: string
          conferido?: boolean
          descricao: string
          divergencia?: string | null
          foto_url?: string | null
          id?: string
          ordem?: number
          origem: string
          updated_at?: string
        }
        Update: {
          chamado_id?: string
          conferido?: boolean
          descricao?: string
          divergencia?: string | null
          foto_url?: string | null
          id?: string
          ordem?: number
          origem?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "entrega_checklist_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_auditoria: {
        Row: {
          acao: string
          campo_alterado: string | null
          criado_em: string
          entidade_id: string
          entidade_tipo: string
          id: string
          usuario_id: string | null
          valor_anterior: string | null
          valor_novo: string | null
        }
        Insert: {
          acao: string
          campo_alterado?: string | null
          criado_em?: string
          entidade_id: string
          entidade_tipo: string
          id?: string
          usuario_id?: string | null
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Update: {
          acao?: string
          campo_alterado?: string | null
          criado_em?: string
          entidade_id?: string
          entidade_tipo?: string
          id?: string
          usuario_id?: string | null
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_auditoria_usuario_profiles_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes: {
        Row: {
          criado_em: string
          destinatario_id: string
          entidade_id: string | null
          entidade_tipo: string | null
          id: string
          lida: boolean
          lida_em: string | null
          link: string | null
          mensagem: string | null
          tipo: string
          titulo: string
        }
        Insert: {
          criado_em?: string
          destinatario_id: string
          entidade_id?: string | null
          entidade_tipo?: string | null
          id?: string
          lida?: boolean
          lida_em?: string | null
          link?: string | null
          mensagem?: string | null
          tipo: string
          titulo: string
        }
        Update: {
          criado_em?: string
          destinatario_id?: string
          entidade_id?: string | null
          entidade_tipo?: string | null
          id?: string
          lida?: boolean
          lida_em?: string | null
          link?: string | null
          mensagem?: string | null
          tipo?: string
          titulo?: string
        }
        Relationships: []
      }
      oportunidade_veiculos: {
        Row: {
          id: string
          oportunidade_id: string
          valor_individual: number | null
          veiculo_id: string
        }
        Insert: {
          id?: string
          oportunidade_id: string
          valor_individual?: number | null
          veiculo_id: string
        }
        Update: {
          id?: string
          oportunidade_id?: string
          valor_individual?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oportunidade_veiculos_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oportunidade_veiculos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oportunidade_veiculos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      oportunidades: {
        Row: {
          cliente_documento: string | null
          cliente_id: string | null
          cliente_nome: string
          codigo: string
          criado_em: string
          criado_por: string | null
          desconto_percentual: number | null
          id: string
          prazo_entrega_prometido: string | null
          responsavel_comercial_id: string | null
          status_oportunidade: Database["public"]["Enums"]["oportunidade_status"]
          tipo_cliente: Database["public"]["Enums"]["tipo_cliente"]
          valor_proposto: number | null
          valor_total_proposto: number | null
        }
        Insert: {
          cliente_documento?: string | null
          cliente_id?: string | null
          cliente_nome: string
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          desconto_percentual?: number | null
          id?: string
          prazo_entrega_prometido?: string | null
          responsavel_comercial_id?: string | null
          status_oportunidade?: Database["public"]["Enums"]["oportunidade_status"]
          tipo_cliente?: Database["public"]["Enums"]["tipo_cliente"]
          valor_proposto?: number | null
          valor_total_proposto?: number | null
        }
        Update: {
          cliente_documento?: string | null
          cliente_id?: string | null
          cliente_nome?: string
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          desconto_percentual?: number | null
          id?: string
          prazo_entrega_prometido?: string | null
          responsavel_comercial_id?: string | null
          status_oportunidade?: Database["public"]["Enums"]["oportunidade_status"]
          tipo_cliente?: Database["public"]["Enums"]["tipo_cliente"]
          valor_proposto?: number | null
          valor_total_proposto?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "oportunidades_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamento_item_anexos: {
        Row: {
          anexo_id: string
          created_at: string
          id: string
          orcamento_item_id: string
        }
        Insert: {
          anexo_id: string
          created_at?: string
          id?: string
          orcamento_item_id: string
        }
        Update: {
          anexo_id?: string
          created_at?: string
          id?: string
          orcamento_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orcamento_item_anexos_anexo_id_fkey"
            columns: ["anexo_id"]
            isOneToOne: false
            referencedRelation: "anexos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_item_anexos_orcamento_item_id_fkey"
            columns: ["orcamento_item_id"]
            isOneToOne: false
            referencedRelation: "orcamento_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamento_itens: {
        Row: {
          classificacao_custo: Database["public"]["Enums"]["classificacao_custo"]
          created_at: string
          id: string
          observacao: string | null
          orcamento_id: string
          tipo_servico: string
          valor: number
        }
        Insert: {
          classificacao_custo?: Database["public"]["Enums"]["classificacao_custo"]
          created_at?: string
          id?: string
          observacao?: string | null
          orcamento_id: string
          tipo_servico: string
          valor?: number
        }
        Update: {
          classificacao_custo?: Database["public"]["Enums"]["classificacao_custo"]
          created_at?: string
          id?: string
          observacao?: string | null
          orcamento_id?: string
          tipo_servico?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "laudo_itens_laudo_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamentos: {
        Row: {
          chamado_id: string | null
          concluido_em: string | null
          concluido_por: string | null
          created_at: string
          data_orcamento: string | null
          descricao_motivo: string | null
          id: string
          motivo_revisao:
            | Database["public"]["Enums"]["motivo_revisao_orcamento"]
            | null
          orcamento_anterior_id: string | null
          parecer_tecnico: string | null
          responsavel_id: string | null
          situacao_versao: string
          solicitado_em: string | null
          solicitado_por_id: string | null
          status: string
          subtotal_custo_comercial: number
          subtotal_custo_manutencao: number
          updated_at: string
          valor_total: number
          veiculo_id: string | null
          versao: number
        }
        Insert: {
          chamado_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          created_at?: string
          data_orcamento?: string | null
          descricao_motivo?: string | null
          id?: string
          motivo_revisao?:
            | Database["public"]["Enums"]["motivo_revisao_orcamento"]
            | null
          orcamento_anterior_id?: string | null
          parecer_tecnico?: string | null
          responsavel_id?: string | null
          situacao_versao?: string
          solicitado_em?: string | null
          solicitado_por_id?: string | null
          status?: string
          subtotal_custo_comercial?: number
          subtotal_custo_manutencao?: number
          updated_at?: string
          valor_total?: number
          veiculo_id?: string | null
          versao?: number
        }
        Update: {
          chamado_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          created_at?: string
          data_orcamento?: string | null
          descricao_motivo?: string | null
          id?: string
          motivo_revisao?:
            | Database["public"]["Enums"]["motivo_revisao_orcamento"]
            | null
          orcamento_anterior_id?: string | null
          parecer_tecnico?: string | null
          responsavel_id?: string | null
          situacao_versao?: string
          solicitado_em?: string | null
          solicitado_por_id?: string | null
          status?: string
          subtotal_custo_comercial?: number
          subtotal_custo_manutencao?: number
          updated_at?: string
          valor_total?: number
          veiculo_id?: string | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "laudos_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "laudos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "laudos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_anterior_fk"
            columns: ["orcamento_anterior_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_solicitado_por_fk"
            columns: ["solicitado_por_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_eventos: {
        Row: {
          autor_id: string | null
          comentario: string | null
          created_at: string
          de_status: string | null
          id: string
          para_status: string | null
          pedido_id: string
        }
        Insert: {
          autor_id?: string | null
          comentario?: string | null
          created_at?: string
          de_status?: string | null
          id?: string
          para_status?: string | null
          pedido_id: string
        }
        Update: {
          autor_id?: string | null
          comentario?: string | null
          created_at?: string
          de_status?: string | null
          id?: string
          para_status?: string | null
          pedido_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          created_at: string
          id: string
          modelo_chassi: string | null
          motivo: string | null
          numero: number
          placa: string | null
          prazo_desejado: string | null
          prefixo: string | null
          prioridade: string | null
          quilometragem: number | null
          responsavel_id: string | null
          solicitante_id: string | null
          status: string
          unidade: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          modelo_chassi?: string | null
          motivo?: string | null
          numero?: number
          placa?: string | null
          prazo_desejado?: string | null
          prefixo?: string | null
          prioridade?: string | null
          quilometragem?: number | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: string
          unidade?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          modelo_chassi?: string | null
          motivo?: string | null
          numero?: number
          placa?: string | null
          prazo_desejado?: string | null
          prefixo?: string | null
          prioridade?: string | null
          quilometragem?: number | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: string
          unidade?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      prep_data_prevista_historico: {
        Row: {
          autor_id: string | null
          chamado_id: string
          created_at: string
          data_anterior: string | null
          data_nova: string
          id: string
          motivo: string
        }
        Insert: {
          autor_id?: string | null
          chamado_id: string
          created_at?: string
          data_anterior?: string | null
          data_nova: string
          id?: string
          motivo: string
        }
        Update: {
          autor_id?: string | null
          chamado_id?: string
          created_at?: string
          data_anterior?: string | null
          data_nova?: string
          id?: string
          motivo?: string
        }
        Relationships: [
          {
            foreignKeyName: "prep_data_prevista_historico_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prep_data_prevista_historico_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      preparacao_itens: {
        Row: {
          chamado_id: string
          codigo: string | null
          created_at: string
          custo_estimado: number | null
          custo_realizado: number | null
          executado: boolean
          id: string
          laudo_item_id: string | null
          observacao: string | null
          ordem: number
          servico: string | null
          severidade: string | null
          titulo: string
          updated_at: string
        }
        Insert: {
          chamado_id: string
          codigo?: string | null
          created_at?: string
          custo_estimado?: number | null
          custo_realizado?: number | null
          executado?: boolean
          id?: string
          laudo_item_id?: string | null
          observacao?: string | null
          ordem?: number
          servico?: string | null
          severidade?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          chamado_id?: string
          codigo?: string | null
          created_at?: string
          custo_estimado?: number | null
          custo_realizado?: number | null
          executado?: boolean
          id?: string
          laudo_item_id?: string | null
          observacao?: string | null
          ordem?: number
          servico?: string | null
          severidade?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preparacao_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          area: Database["public"]["Enums"]["app_area"]
          ativo: boolean
          avatar_url: string | null
          created_at: string
          email: string | null
          id: string
          nome: string | null
          nome_completo: string | null
          perfil: Database["public"]["Enums"]["app_perfil"]
          role: Database["public"]["Enums"]["user_role"]
          telefone: string | null
          unidade: string | null
          updated_at: string
        }
        Insert: {
          area?: Database["public"]["Enums"]["app_area"]
          ativo?: boolean
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id: string
          nome?: string | null
          nome_completo?: string | null
          perfil?: Database["public"]["Enums"]["app_perfil"]
          role?: Database["public"]["Enums"]["user_role"]
          telefone?: string | null
          unidade?: string | null
          updated_at?: string
        }
        Update: {
          area?: Database["public"]["Enums"]["app_area"]
          ativo?: boolean
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id?: string
          nome?: string | null
          nome_completo?: string | null
          perfil?: Database["public"]["Enums"]["app_perfil"]
          role?: Database["public"]["Enums"]["user_role"]
          telefone?: string | null
          unidade?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      recebimentos: {
        Row: {
          chamado_id: string
          comprovante_url: string | null
          created_at: string
          data_recebimento: string
          forma_recebimento: string | null
          id: string
          observacao: string | null
          oportunidade_id: string | null
          registrado_por: string | null
          tipo: Database["public"]["Enums"]["recebimento_tipo"]
          valor: number
          veiculo_id: string
        }
        Insert: {
          chamado_id: string
          comprovante_url?: string | null
          created_at?: string
          data_recebimento?: string
          forma_recebimento?: string | null
          id?: string
          observacao?: string | null
          oportunidade_id?: string | null
          registrado_por?: string | null
          tipo: Database["public"]["Enums"]["recebimento_tipo"]
          valor: number
          veiculo_id: string
        }
        Update: {
          chamado_id?: string
          comprovante_url?: string | null
          created_at?: string
          data_recebimento?: string
          forma_recebimento?: string | null
          id?: string
          observacao?: string | null
          oportunidade_id?: string | null
          registrado_por?: string | null
          tipo?: Database["public"]["Enums"]["recebimento_tipo"]
          valor?: number
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recebimentos_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_oportunidade_id_fkey"
            columns: ["oportunidade_id"]
            isOneToOne: false
            referencedRelation: "oportunidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      tipos_equipamento_embarcado: {
        Row: {
          ativo: boolean
          atualizado_em: string
          criado_em: string
          descricao: string | null
          id: string
          nome: string
          ordem: number
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      transferencia_alertas: {
        Row: {
          chamado_id: string
          data_prevista: string
          destinatarios: string | null
          enviado_em: string | null
          id: string
          marco: string
        }
        Insert: {
          chamado_id: string
          data_prevista: string
          destinatarios?: string | null
          enviado_em?: string | null
          id?: string
          marco: string
        }
        Update: {
          chamado_id?: string
          data_prevista?: string
          destinatarios?: string | null
          enviado_em?: string | null
          id?: string
          marco?: string
        }
        Relationships: [
          {
            foreignKeyName: "transferencia_alertas_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades_operacionais: {
        Row: {
          ativo: boolean
          cidade: string | null
          created_at: string
          id: string
          nome: string
          uf: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cidade?: string | null
          created_at?: string
          id?: string
          nome: string
          uf?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cidade?: string | null
          created_at?: string
          id?: string
          nome?: string
          uf?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      veiculo_comercial: {
        Row: {
          interessado_contato: string | null
          interessado_nome: string | null
          observacoes: string | null
          updated_at: string
          valor_esperado: number | null
          valor_minimo: number | null
          valor_proposta: number | null
          veiculo_id: string
        }
        Insert: {
          interessado_contato?: string | null
          interessado_nome?: string | null
          observacoes?: string | null
          updated_at?: string
          valor_esperado?: number | null
          valor_minimo?: number | null
          valor_proposta?: number | null
          veiculo_id: string
        }
        Update: {
          interessado_contato?: string | null
          interessado_nome?: string | null
          observacoes?: string | null
          updated_at?: string
          valor_esperado?: number | null
          valor_minimo?: number | null
          valor_proposta?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_comercial_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_comercial_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_diretoria: {
        Row: {
          aprovado: boolean | null
          aprovado_em: string | null
          aprovado_por: string | null
          parecer: string | null
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          aprovado?: boolean | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          parecer?: string | null
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          aprovado?: boolean | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          parecer?: string | null
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_diretoria_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_diretoria_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_documentacao: {
        Row: {
          crlv_ok: boolean | null
          documentos_pendentes: string | null
          observacoes: string | null
          renavam: string | null
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          crlv_ok?: boolean | null
          documentos_pendentes?: string | null
          observacoes?: string | null
          renavam?: string | null
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          crlv_ok?: boolean | null
          documentos_pendentes?: string | null
          observacoes?: string | null
          renavam?: string | null
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_documentacao_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_documentacao_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_financeiro: {
        Row: {
          comissao: number | null
          data_recebimento: string | null
          forma_pagamento: string | null
          observacoes: string | null
          updated_at: string
          valor_venda: number | null
          veiculo_id: string
        }
        Insert: {
          comissao?: number | null
          data_recebimento?: string | null
          forma_pagamento?: string | null
          observacoes?: string | null
          updated_at?: string
          valor_venda?: number | null
          veiculo_id: string
        }
        Update: {
          comissao?: number | null
          data_recebimento?: string | null
          forma_pagamento?: string | null
          observacoes?: string | null
          updated_at?: string
          valor_venda?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_financeiro_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_financeiro_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_manutencao: {
        Row: {
          custo_reparo_estimado: number | null
          itens_avaliados: string | null
          laudo_previo: string | null
          observacoes: string | null
          quilometragem: number | null
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          custo_reparo_estimado?: number | null
          itens_avaliados?: string | null
          laudo_previo?: string | null
          observacoes?: string | null
          quilometragem?: number | null
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          custo_reparo_estimado?: number | null
          itens_avaliados?: string | null
          laudo_previo?: string | null
          observacoes?: string | null
          quilometragem?: number | null
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_manutencao_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_manutencao_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_multas_debitos: {
        Row: {
          observacoes: string | null
          outros_debitos: number | null
          updated_at: string
          valor_ipva: number | null
          valor_licenciamento: number | null
          valor_multas: number | null
          veiculo_id: string
        }
        Insert: {
          observacoes?: string | null
          outros_debitos?: number | null
          updated_at?: string
          valor_ipva?: number | null
          valor_licenciamento?: number | null
          valor_multas?: number | null
          veiculo_id: string
        }
        Update: {
          observacoes?: string | null
          outros_debitos?: number | null
          updated_at?: string
          valor_ipva?: number | null
          valor_licenciamento?: number | null
          valor_multas?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_multas_debitos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculo_multas_debitos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculos: {
        Row: {
          acessorios: string | null
          ano_fabricacao: number | null
          ano_modelo: number | null
          ata_validacao: number | null
          capacidade: number | null
          config_eixos: string | null
          created_at: string
          criado_por: string | null
          custo_comercial_orcado: number
          custo_manutencao_orcado: number
          custo_preparacao_orcado: number | null
          custo_preparacao_realizado: number | null
          demonstracao: boolean
          deposito_em_conta: number | null
          desconto_pct: number | null
          empresa: string | null
          filial: string | null
          id: string
          marca: string | null
          marca_carroceria: string | null
          modelo: string | null
          modelo_carroceria: string | null
          modelo_chassi: string | null
          observ_veiculo: string | null
          observacao_geral: string | null
          operacao: string | null
          pagamento_via: string | null
          placa: string | null
          prazo_desejado: string | null
          preco_ata: number | null
          preco_orcamento_id: string | null
          preco_sugerido_venda: number | null
          prefixo: string
          prefixo_frota: string | null
          prioridade: string | null
          quilometragem: number | null
          regional: string | null
          renavam: string | null
          responsavel_id: string | null
          solicitante_id: string | null
          status: Database["public"]["Enums"]["status_veiculo"]
          status_veiculo: Database["public"]["Enums"]["veiculo_status"]
          sugerido_para_venda: number | null
          tipo: string | null
          uf: string | null
          unidade: string | null
          updated_at: string
          valor_a_receber: number | null
          valor_de_venda: number | null
        }
        Insert: {
          acessorios?: string | null
          ano_fabricacao?: number | null
          ano_modelo?: number | null
          ata_validacao?: number | null
          capacidade?: number | null
          config_eixos?: string | null
          created_at?: string
          criado_por?: string | null
          custo_comercial_orcado?: number
          custo_manutencao_orcado?: number
          custo_preparacao_orcado?: number | null
          custo_preparacao_realizado?: number | null
          demonstracao?: boolean
          deposito_em_conta?: number | null
          desconto_pct?: number | null
          empresa?: string | null
          filial?: string | null
          id?: string
          marca?: string | null
          marca_carroceria?: string | null
          modelo?: string | null
          modelo_carroceria?: string | null
          modelo_chassi?: string | null
          observ_veiculo?: string | null
          observacao_geral?: string | null
          operacao?: string | null
          pagamento_via?: string | null
          placa?: string | null
          prazo_desejado?: string | null
          preco_ata?: number | null
          preco_orcamento_id?: string | null
          preco_sugerido_venda?: number | null
          prefixo: string
          prefixo_frota?: string | null
          prioridade?: string | null
          quilometragem?: number | null
          regional?: string | null
          renavam?: string | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: Database["public"]["Enums"]["status_veiculo"]
          status_veiculo?: Database["public"]["Enums"]["veiculo_status"]
          sugerido_para_venda?: number | null
          tipo?: string | null
          uf?: string | null
          unidade?: string | null
          updated_at?: string
          valor_a_receber?: number | null
          valor_de_venda?: number | null
        }
        Update: {
          acessorios?: string | null
          ano_fabricacao?: number | null
          ano_modelo?: number | null
          ata_validacao?: number | null
          capacidade?: number | null
          config_eixos?: string | null
          created_at?: string
          criado_por?: string | null
          custo_comercial_orcado?: number
          custo_manutencao_orcado?: number
          custo_preparacao_orcado?: number | null
          custo_preparacao_realizado?: number | null
          demonstracao?: boolean
          deposito_em_conta?: number | null
          desconto_pct?: number | null
          empresa?: string | null
          filial?: string | null
          id?: string
          marca?: string | null
          marca_carroceria?: string | null
          modelo?: string | null
          modelo_carroceria?: string | null
          modelo_chassi?: string | null
          observ_veiculo?: string | null
          observacao_geral?: string | null
          operacao?: string | null
          pagamento_via?: string | null
          placa?: string | null
          prazo_desejado?: string | null
          preco_ata?: number | null
          preco_orcamento_id?: string | null
          preco_sugerido_venda?: number | null
          prefixo?: string
          prefixo_frota?: string | null
          prioridade?: string | null
          quilometragem?: number | null
          regional?: string | null
          renavam?: string | null
          responsavel_id?: string | null
          solicitante_id?: string | null
          status?: Database["public"]["Enums"]["status_veiculo"]
          status_veiculo?: Database["public"]["Enums"]["veiculo_status"]
          sugerido_para_venda?: number | null
          tipo?: string | null
          uf?: string | null
          unidade?: string | null
          updated_at?: string
          valor_a_receber?: number | null
          valor_de_venda?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "veiculos_preco_orcamento_id_fkey"
            columns: ["preco_orcamento_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculos_responsavel_profiles_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_eventos: {
        Row: {
          autor_id: string | null
          campo_alterado: string | null
          comentario: string | null
          created_at: string
          de_status: Database["public"]["Enums"]["status_veiculo"] | null
          id: string
          para_status: Database["public"]["Enums"]["status_veiculo"] | null
          tipo: string
          valor_anterior: string | null
          valor_novo: string | null
          veiculo_id: string
        }
        Insert: {
          autor_id?: string | null
          campo_alterado?: string | null
          comentario?: string | null
          created_at?: string
          de_status?: Database["public"]["Enums"]["status_veiculo"] | null
          id?: string
          para_status?: Database["public"]["Enums"]["status_veiculo"] | null
          tipo: string
          valor_anterior?: string | null
          valor_novo?: string | null
          veiculo_id: string
        }
        Update: {
          autor_id?: string | null
          campo_alterado?: string | null
          comentario?: string | null
          created_at?: string
          de_status?: Database["public"]["Enums"]["status_veiculo"] | null
          id?: string
          para_status?: Database["public"]["Enums"]["status_veiculo"] | null
          tipo?: string
          valor_anterior?: string | null
          valor_novo?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_eventos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_eventos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos_seg"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      veiculos_seg: {
        Row: {
          acessorios: string | null
          ano_fabricacao: number | null
          ano_modelo: number | null
          ata_validacao: number | null
          capacidade: number | null
          config_eixos: string | null
          created_at: string | null
          criado_por: string | null
          custo_comercial_orcado: number | null
          custo_manutencao_orcado: number | null
          custo_preparacao_orcado: number | null
          custo_preparacao_realizado: number | null
          demonstracao: boolean | null
          deposito_em_conta: number | null
          desconto_pct: number | null
          empresa: string | null
          filial: string | null
          id: string | null
          marca: string | null
          marca_carroceria: string | null
          modelo: string | null
          modelo_carroceria: string | null
          modelo_chassi: string | null
          observ_veiculo: string | null
          observacao_geral: string | null
          operacao: string | null
          pagamento_via: string | null
          placa: string | null
          prazo_desejado: string | null
          preco_ata: number | null
          preco_orcamento_id: string | null
          preco_sugerido_venda: number | null
          prefixo: string | null
          prefixo_frota: string | null
          prioridade: string | null
          quilometragem: number | null
          regional: string | null
          renavam: string | null
          responsavel_id: string | null
          solicitante_id: string | null
          status: Database["public"]["Enums"]["status_veiculo"] | null
          status_veiculo: Database["public"]["Enums"]["veiculo_status"] | null
          sugerido_para_venda: number | null
          tipo: string | null
          uf: string | null
          unidade: string | null
          updated_at: string | null
          valor_a_receber: number | null
          valor_de_venda: number | null
        }
        Relationships: [
          {
            foreignKeyName: "veiculos_preco_orcamento_id_fkey"
            columns: ["preco_orcamento_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "veiculos_responsavel_profiles_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      abrir_chamado_area: {
        Args: { p_observacoes?: string; p_tipo: string; p_veiculo: string }
        Returns: string
      }
      abrir_orcamento: { Args: { p_chamado: string }; Returns: string }
      abrir_transferencia_pos_entrega: {
        Args: { p_data?: string; p_veiculo: string }
        Returns: string
      }
      agendar_entrega_nf: {
        Args: {
          p_chamado: string
          p_confirmacao: string
          p_data: string
          p_hora: string
          p_local: string
          p_motivo?: string
          p_recebedor_cpf: string
          p_recebedor_nome: string
        }
        Returns: undefined
      }
      aplicar_uf_veiculos: { Args: never; Returns: number }
      arquivo_permitido: { Args: { _metadata: Json }; Returns: boolean }
      auditar: {
        Args: {
          _acao: string
          _antes: string
          _campo: string
          _depois: string
          _ent_id: string
          _ent_tipo: string
        }
        Returns: undefined
      }
      avaliar_gate_liberacao: { Args: { p_veiculo: string }; Returns: boolean }
      chamado_tipo_perfis: {
        Args: { _tipo: Database["public"]["Enums"]["chamado_tipo"] }
        Returns: Database["public"]["Enums"]["app_perfil"][]
      }
      cliente_gestao: { Args: never; Returns: boolean }
      concluir_chamado_area: {
        Args: { p_chamado: string; p_comentario?: string }
        Returns: undefined
      }
      concluir_orcamento: { Args: { p_orcamento: string }; Returns: undefined }
      concluir_retirada_embarcados: {
        Args: { p_chamado: string; p_comentario?: string }
        Returns: undefined
      }
      concluir_revisao_orcamento: {
        Args: { p_chamado: string; p_comentario?: string }
        Returns: undefined
      }
      concluir_transferencia: {
        Args: { p_chamado: string; p_data: string; p_evidencia: string }
        Returns: undefined
      }
      confirmar_recebimento: {
        Args: {
          p_chamado: string
          p_comprovante?: string
          p_data: string
          p_forma?: string
          p_tipo: string
          p_valor: number
        }
        Returns: string
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      decidir_aprovacao: {
        Args: { p_aprovacao: string; p_comentario: string; p_decisao: string }
        Returns: undefined
      }
      definir_data_prevista_entrega: {
        Args: { p_chamado: string; p_data: string; p_motivo?: string }
        Returns: undefined
      }
      distancia_entrega: {
        Args: { p_uf_destino: string; p_uf_origem: string }
        Returns: {
          km: number
          origem_dado: string
        }[]
      }
      garantir_oportunidade: {
        Args: { p_cliente: string; p_veiculo: string }
        Returns: string
      }
      gerar_cenario_homologacao: { Args: { p_cenario: string }; Returns: Json }
      gerar_checklist_entrega: { Args: { p_chamado: string }; Returns: number }
      get_area: {
        Args: { uid: string }
        Returns: Database["public"]["Enums"]["app_area"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_user_role: {
        Args: { _role: Database["public"]["Enums"]["user_role"]; _uid: string }
        Returns: boolean
      }
      hom_criar_veiculo: {
        Args: {
          p_ata: number
          p_status: Database["public"]["Enums"]["veiculo_status"]
          p_sufixo: string
        }
        Returns: string
      }
      hom_orcamento_concluido: {
        Args: { p_com: number; p_man: number; p_veiculo: string }
        Returns: string
      }
      iniciar_negociacao: {
        Args: {
          p_cliente: string
          p_prazo_entrega?: string
          p_veiculos: string[]
        }
        Returns: string
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_area_active: {
        Args: { _areas: Database["public"]["Enums"]["app_area"][] }
        Returns: boolean
      }
      is_authenticated_active: { Args: never; Returns: boolean }
      marcar_veiculo_demonstracao: {
        Args: { p_valor: boolean; p_veiculo: string }
        Returns: undefined
      }
      meu_telefone: { Args: never; Returns: string }
      mover_pedido: {
        Args: { p_comentario?: string; p_novo_status: string; p_pedido: string }
        Returns: undefined
      }
      notificar: {
        Args: {
          _dest: string
          _ent_id: string
          _ent_tipo: string
          _link: string
          _msg: string
          _tipo: string
          _titulo: string
        }
        Returns: undefined
      }
      notificar_chamados_vencidos: { Args: never; Returns: number }
      notificar_perfis: {
        Args: {
          _ent_id: string
          _ent_tipo: string
          _excluir?: string
          _link: string
          _msg: string
          _perfis: Database["public"]["Enums"]["app_perfil"][]
          _tipo: string
          _titulo: string
        }
        Returns: undefined
      }
      oportunidade_do_veiculo: { Args: { _veiculo: string }; Returns: string }
      perfil_atual: {
        Args: never
        Returns: Database["public"]["Enums"]["app_perfil"]
      }
      perfil_to_area: {
        Args: { _perfil: Database["public"]["Enums"]["app_perfil"] }
        Returns: Database["public"]["Enums"]["app_area"]
      }
      pode_editar_area: {
        Args: { _area: Database["public"]["Enums"]["app_area"] }
        Returns: boolean
      }
      pode_editar_cliente: { Args: { _cliente: string }; Returns: boolean }
      pode_editar_oportunidade: {
        Args: { _oportunidade: string }
        Returns: boolean
      }
      pode_ver_cliente: { Args: { _cliente: string }; Returns: boolean }
      pode_ver_dado_comercial: { Args: never; Returns: boolean }
      pode_ver_oportunidade: {
        Args: { _oportunidade: string }
        Returns: boolean
      }
      preco_aprovado: { Args: { _veiculo: string }; Returns: boolean }
      previa_reset_demonstracao: { Args: never; Returns: Json }
      processar_alertas_transferencia: { Args: never; Returns: number }
      propor_valor_venda: {
        Args: {
          p_cliente?: string
          p_justificativa?: string
          p_valor: number
          p_veiculo: string
        }
        Returns: Json
      }
      proximo_codigo: { Args: { _prefixo: string }; Returns: string }
      registrar_entrega: {
        Args: {
          p_aceite?: boolean
          p_chamado: string
          p_km?: string
          p_recebedor_cpf: string
          p_recebedor_nome: string
        }
        Returns: undefined
      }
      registrar_entrega_nao_realizada: {
        Args: { p_chamado: string; p_motivo: string }
        Returns: undefined
      }
      registrar_nota_fiscal: {
        Args: {
          p_arquivo: string
          p_chamado: string
          p_comentario?: string
          p_numero: string
          p_serie: string
        }
        Returns: string
      }
      resetar_dados_demonstracao: {
        Args: { p_confirmacao: string }
        Returns: Json
      }
      solicitar_orcamento: {
        Args: {
          p_fotos?: Json
          p_observacoes: string
          p_prazo_desejado: string
          p_veiculo: string
        }
        Returns: string
      }
      solicitar_revisao_orcamento: {
        Args: {
          p_confirmar_contrato?: boolean
          p_descricao: string
          p_itens?: string[]
          p_motivo: Database["public"]["Enums"]["motivo_revisao_orcamento"]
          p_veiculo: string
        }
        Returns: string
      }
      tem_documento_veiculo: { Args: { _veiculo: string }; Returns: boolean }
      tem_embarcados_retirados: { Args: { _veiculo: string }; Returns: boolean }
      tem_orcamento_concluido: { Args: { _veiculo: string }; Returns: boolean }
      tem_pagamento_confirmado: {
        Args: { _oportunidade: string; _veiculo: string }
        Returns: boolean
      }
      tem_perfil: {
        Args: { _perfis: Database["public"]["Enums"]["app_perfil"][] }
        Returns: boolean
      }
      tem_quitacao: {
        Args: { _oportunidade: string; _veiculo: string }
        Returns: boolean
      }
      tem_recebimento: {
        Args: { _oportunidade: string; _veiculo: string }
        Returns: boolean
      }
      total_recebido_oportunidade: {
        Args: { _oportunidade: string; _veiculo: string }
        Returns: number
      }
      valor_total_oportunidade: {
        Args: { _oportunidade: string }
        Returns: number
      }
      veiculo_valores: {
        Args: { _veiculo: string }
        Returns: {
          custo_comercial_orcado: number
          custo_manutencao_orcado: number
          custo_preparacao_orcado: number
          custo_preparacao_realizado: number
          deposito_em_conta: number
          desconto_pct: number
          preco_ata: number
          preco_sugerido_venda: number
          valor_a_receber: number
          valor_de_venda: number
        }[]
      }
    }
    Enums: {
      anexo_tipo: "FOTO" | "DOCUMENTO" | "COMPROVANTE"
      app_area:
        | "comercial"
        | "manutencao"
        | "admin"
        | "diretoria"
        | "documentacao"
        | "multas_debitos"
        | "financeiro"
        | "consulta"
      app_perfil:
        | "administrador"
        | "comercial"
        | "gerente_comercial"
        | "diretoria"
        | "manutencao"
        | "documentacao"
        | "multas_debitos"
        | "financeiro"
        | "consulta"
      app_role: "admin" | "user"
      aprovacao_decisao: "PENDENTE" | "APROVADO" | "REPROVADO"
      aprovacao_nivel: "GERENTE" | "DIRETORIA"
      chamado_escopo: "VEICULO" | "OPORTUNIDADE"
      chamado_status:
        | "ABERTO"
        | "EM_ANDAMENTO"
        | "PENDENTE_TERCEIRO"
        | "CONCLUIDO"
        | "CANCELADO"
      chamado_tipo:
        | "ORCAMENTO"
        | "PREPARACAO"
        | "DOCUMENTACAO"
        | "MULTAS_DEBITOS"
        | "FINANCEIRO"
        | "CONTRATO"
        | "NOTA_FISCAL"
        | "ENTREGA"
        | "ENTREGA_POSVENDA"
        | "RETIRADA_EMBARCADOS"
        | "ORCAMENTO_REVISAO"
      classificacao_custo: "CUSTO_COMERCIAL" | "CUSTO_MANUTENCAO"
      cliente_etapa:
        | "NOVO"
        | "EM_CONTATO"
        | "PROPOSTA_ENVIADA"
        | "NEGOCIACAO"
        | "GANHO"
        | "PERDIDO"
      cliente_interacao_tipo: "NOTA" | "CONTATO" | "MUDANCA_ETAPA"
      cliente_interesse_situacao:
        | "INTERESSE"
        | "PROPOSTA"
        | "FECHADO"
        | "DESCARTADO"
      debito_tipo: "MULTA" | "IPVA" | "LICENCIAMENTO" | "SEGURO" | "BLOQUEIO"
      destino_embarcado:
        | "DEVOLVIDO_ESTOQUE"
        | "REINSTALADO_OUTRO_VEICULO"
        | "DESCARTADO_POR_AVARIA"
      doc_item_status: "PENDENTE" | "EM_ANDAMENTO" | "CONCLUIDO"
      laudo_bloco: "EXTERNA" | "INTERNA"
      laudo_severidade: "BOM" | "REGULAR" | "RUIM"
      laudo_status: "RASCUNHO" | "CONCLUIDO"
      motivo_revisao_orcamento:
        | "MUDANCA_ESCOPO"
        | "AVARIA_POSTERIOR"
        | "RENEGOCIACAO"
        | "DIVERGENCIA"
        | "OUTRO"
      oportunidade_status:
        | "ABERTA"
        | "EM_APROVACAO"
        | "GANHA"
        | "PERDIDA"
        | "CANCELADA"
        | "VENDA_CONFIRMADA"
        | "EM_EXECUCAO"
        | "ENTREGA_PARCIAL"
        | "CONCLUIDA"
      recebimento_tipo: "SINAL" | "QUITACAO"
      status_veiculo:
        | "CADASTRADO"
        | "EM_AVALIACAO_COMERCIAL"
        | "EM_AVALIACAO_MANUTENCAO"
        | "PENDENTE_DOCUMENTACAO"
        | "PENDENTE_MULTAS_DEBITOS"
        | "EM_APROVACAO_DIRETORIA"
        | "EM_NEGOCIACAO"
        | "VENDIDO"
        | "CANCELADO"
      tipo_cliente: "PF" | "PJ"
      user_role:
        | "ADMIN"
        | "COMERCIAL"
        | "GERENTE_COMERCIAL"
        | "DIRETORIA"
        | "MANUTENCAO"
        | "DOCUMENTACAO"
        | "MULTAS_DEBITOS"
        | "FINANCEIRO"
        | "CONSULTA"
      veiculo_status:
        | "DISPONIVEL"
        | "EM_NEGOCIACAO"
        | "EM_ORCAMENTO"
        | "ORCAMENTO_CONCLUIDO"
        | "AGUARDANDO_APROVACAO"
        | "AGUARDANDO_PAGAMENTO"
        | "EM_PREPARACAO"
        | "EM_REGULARIZACAO"
        | "PRONTO_PARA_ENTREGA"
        | "ENTREGUE"
        | "CANCELADO"
        | "EM_CONTRATACAO"
        | "ENTREGA_AGENDADA"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      anexo_tipo: ["FOTO", "DOCUMENTO", "COMPROVANTE"],
      app_area: [
        "comercial",
        "manutencao",
        "admin",
        "diretoria",
        "documentacao",
        "multas_debitos",
        "financeiro",
        "consulta",
      ],
      app_perfil: [
        "administrador",
        "comercial",
        "gerente_comercial",
        "diretoria",
        "manutencao",
        "documentacao",
        "multas_debitos",
        "financeiro",
        "consulta",
      ],
      app_role: ["admin", "user"],
      aprovacao_decisao: ["PENDENTE", "APROVADO", "REPROVADO"],
      aprovacao_nivel: ["GERENTE", "DIRETORIA"],
      chamado_escopo: ["VEICULO", "OPORTUNIDADE"],
      chamado_status: [
        "ABERTO",
        "EM_ANDAMENTO",
        "PENDENTE_TERCEIRO",
        "CONCLUIDO",
        "CANCELADO",
      ],
      chamado_tipo: [
        "ORCAMENTO",
        "PREPARACAO",
        "DOCUMENTACAO",
        "MULTAS_DEBITOS",
        "FINANCEIRO",
        "CONTRATO",
        "NOTA_FISCAL",
        "ENTREGA",
        "ENTREGA_POSVENDA",
        "RETIRADA_EMBARCADOS",
        "ORCAMENTO_REVISAO",
      ],
      classificacao_custo: ["CUSTO_COMERCIAL", "CUSTO_MANUTENCAO"],
      cliente_etapa: [
        "NOVO",
        "EM_CONTATO",
        "PROPOSTA_ENVIADA",
        "NEGOCIACAO",
        "GANHO",
        "PERDIDO",
      ],
      cliente_interacao_tipo: ["NOTA", "CONTATO", "MUDANCA_ETAPA"],
      cliente_interesse_situacao: [
        "INTERESSE",
        "PROPOSTA",
        "FECHADO",
        "DESCARTADO",
      ],
      debito_tipo: ["MULTA", "IPVA", "LICENCIAMENTO", "SEGURO", "BLOQUEIO"],
      destino_embarcado: [
        "DEVOLVIDO_ESTOQUE",
        "REINSTALADO_OUTRO_VEICULO",
        "DESCARTADO_POR_AVARIA",
      ],
      doc_item_status: ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDO"],
      laudo_bloco: ["EXTERNA", "INTERNA"],
      laudo_severidade: ["BOM", "REGULAR", "RUIM"],
      laudo_status: ["RASCUNHO", "CONCLUIDO"],
      motivo_revisao_orcamento: [
        "MUDANCA_ESCOPO",
        "AVARIA_POSTERIOR",
        "RENEGOCIACAO",
        "DIVERGENCIA",
        "OUTRO",
      ],
      oportunidade_status: [
        "ABERTA",
        "EM_APROVACAO",
        "GANHA",
        "PERDIDA",
        "CANCELADA",
        "VENDA_CONFIRMADA",
        "EM_EXECUCAO",
        "ENTREGA_PARCIAL",
        "CONCLUIDA",
      ],
      recebimento_tipo: ["SINAL", "QUITACAO"],
      status_veiculo: [
        "CADASTRADO",
        "EM_AVALIACAO_COMERCIAL",
        "EM_AVALIACAO_MANUTENCAO",
        "PENDENTE_DOCUMENTACAO",
        "PENDENTE_MULTAS_DEBITOS",
        "EM_APROVACAO_DIRETORIA",
        "EM_NEGOCIACAO",
        "VENDIDO",
        "CANCELADO",
      ],
      tipo_cliente: ["PF", "PJ"],
      user_role: [
        "ADMIN",
        "COMERCIAL",
        "GERENTE_COMERCIAL",
        "DIRETORIA",
        "MANUTENCAO",
        "DOCUMENTACAO",
        "MULTAS_DEBITOS",
        "FINANCEIRO",
        "CONSULTA",
      ],
      veiculo_status: [
        "DISPONIVEL",
        "EM_NEGOCIACAO",
        "EM_ORCAMENTO",
        "ORCAMENTO_CONCLUIDO",
        "AGUARDANDO_APROVACAO",
        "AGUARDANDO_PAGAMENTO",
        "EM_PREPARACAO",
        "EM_REGULARIZACAO",
        "PRONTO_PARA_ENTREGA",
        "ENTREGUE",
        "CANCELADO",
        "EM_CONTRATACAO",
        "ENTREGA_AGENDADA",
      ],
    },
  },
} as const
