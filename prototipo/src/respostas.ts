import {db,getUserId} from './db'
import {avisar} from './ambiente'

/** Substitui rotas HTTP por respostas no próprio documento. Descarta senhas. */
export function instalarRespostas(){
  window.fetch=async(input,opts)=>{
    const url=String(input)
    const erro=(error:string,status=400)=>Response.json({error},{status})
    if(url==='/api/empresa-ativa') return Response.json({vinculos:[{empresa_id:'studio',nome:db.empresas[0].nome,role:'profissional'}]})
    if(url==='/api/profissionais' || url==='/api/convites'){
      const {nome,telefone,email,role,userId,tipo_contrato,percentual_comissao}=JSON.parse(String(opts?.body))
      const percentual=Number(String(percentual_comissao||0).replace(',','.'))
      if(!Number.isFinite(percentual)||percentual<0||percentual>100) return erro('Informe uma comissão de 0 a 100%.')
      if(email && db.users.some(u=>u.id!==userId && u.email===email)) return erro('Este e-mail já está cadastrado.',409)
      const user=db.users.find(u=>u.id===userId) ?? {id:crypto.randomUUID()}
      const membro=db.empresa_membros.find(m=>m.user_id===user.id) ?? {id:crypto.randomUUID(),empresa_id:'studio',user_id:user.id,role,ativo:true,percentual_comissao:0}
      Object.assign(user,{nome,telefone})
      if(email!==undefined) user.email=email
      if(tipo_contrato!==undefined) membro.tipo_contrato=tipo_contrato
      if(percentual_comissao!==undefined) membro.percentual_comissao=percentual
      if(!userId) db.users.push(user)
      if(url==='/api/convites'){
        const convite={...membro,nome,email,status:'pendente',convidado_por:getUserId(),criado_em:new Date().toISOString()}
        db.convites_equipe.push(convite)
        avisar('Convite simulado. Nenhum e-mail foi enviado.')
        return Response.json({status:'convite_pendente',convite})
      }
      if(!userId) db.empresa_membros.push(membro)
      return Response.json({status:userId?'atualizado':'criado',membro:{...membro,user}})
    }
    avisar('Consulta externa indisponível na demonstração.')
    return erro('Preencha manualmente na demonstração.',404)
  }
}
