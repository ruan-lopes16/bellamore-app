import type {ImgHTMLAttributes} from 'react'
export default function Imagem({unoptimized:_,priority:__,fill:___, ...props}:ImgHTMLAttributes<HTMLImageElement>&{unoptimized?:boolean;priority?:boolean;fill?:boolean}){
  return <img {...props}/>
}
